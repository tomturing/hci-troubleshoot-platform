# server-platform-aspace-index（精简模块索引）
> 从 `server-platform-aspace.md` 抽出，仅含「模块名称 / 源码路径 / 日志文件」三列。
> 详细模块描述、功能列表、业务数据流等保留在原文件，按需深入。

| 模块名称 | 源码路径 | 日志文件 |
|---|---|---|
| aksk_update | `<aspace代码路径>/services/aksk_update` | system.log |
| alarmmail | `<aspace代码路径>/services/alarmmail` | alarmmailsnd.ini 日志 |
| arpnotify | `<aspace代码路径>/services/arpnotify` | system.log |
| boa_cluster | `<aspace代码路径>/services/boa_cluster` | boa.log |
| clusterd | `<aspace代码路径>/services/clusterd` | clusterd.ini 日志 |
| dnsd | `<aspace代码路径>/services/dnsd` | dnsd.ini 日志 |
| fwserver | `<aspace代码路径>/services/fwserver` | fwlog |
| dbproxyd | `<aspace代码路径>/services/go/dbproxyd` | /sf/log/dbproxyd |
| policymgrd | `<aspace代码路径>/services/go/policymgrd` | /sf/log/policymgrd |
| session_ng | `<aspace代码路径>/services/go/session_ng` | /sf/log/session_ng |
| udmd | `<aspace代码路径>/services/go/udmd` | /sf/log/udmd |
| vdcmgrd | `<aspace代码路径>/services/go/vdcmgrd` | /sf/log/vdcmgrd |
| spbetter | `<aspace代码路径>/services/go/spbetter` | spbetter 日志 |
| zion | `<aspace代码路径>/services/go/zion` | 随宿主服务日志 |
| menuconfigd | `<aspace代码路径>/services/menuconfigd` | menuconfigd 日志 |
| ProcessMonitor | `<aspace代码路径>/services/ProcessMonitor` | /var/rlog.txt、/hislog/bugreport/new/BLOCK-*.txt |
| rpc_proxy | `<aspace代码路径>/services/rpc_proxy` | rpc_proxy 日志 |
| sangfor_waf | `<aspace代码路径>/services/sangfor_waf` | 调用方日志 |
| schannel | `<aspace代码路径>/services/schannel` | schannel 日志 |
| schedule | `<aspace代码路径>/services/schedule` | schedule 日志 |
| session_sync | `<aspace代码路径>/services/session_sync` | session_sync 日志 |
| smbnetfs | `<aspace代码路径>/services/smbnetfs` | smbnetfs 日志 |
| sms | `<aspace代码路径>/services/sms` | smssp/sms_proxy 日志 |
| snmpagent | `<aspace代码路径>/services/snmpagent` | snmpagent.ini 日志 |
| sslnotifier | `<aspace代码路径>/services/sslnotifier` | sslnotifier 日志 |
| syslog-ng | `<aspace代码路径>/services/syslog-ng` | unit_test 控制台 |
| sys_state | `<aspace代码路径>/services/sys_state` | sys_state 日志 |
| tcmgrd | `<aspace代码路径>/services/tcmgrd` | tcmgrd 日志 |
| tcsession_sync | `<aspace代码路径>/services/tcsession_sync` | tcsession_sync 日志 |
| updateme | `<aspace代码路径>/services/updateme` | /logfs/updateme |
| vdclogd | `<aspace代码路径>/services/vdclogd` | /hislog/vdclog/netseclog/yyyymmdd_netseclog.sq3 |
| libaksk | `<aspace代码路径>/libcore/libaksk` | /sf/data/aksk/log |
| libattkdb | `<aspace代码路径>/libcore/libattkdb` | system.log |
| libclusterd | `<aspace代码路径>/libcore/libclusterd` | system.log |
| libconf | `<aspace代码路径>/libcore/libconf` | 无 |
| libcrdb | `<aspace代码路径>/libcore/libcrdb` | system.log |
| libcstring | `<aspace代码路径>/libcore/libcstring` | 无 |
| libctrl | `<aspace代码路径>/libcore/libctrl` | system.log |
| libgplatxml | `<aspace代码路径>/libcore/libgplatxml` | 无 |
| libi18n | `<aspace代码路径>/libcore/libi18n` | system.log |
| libip_compatible | `<aspace代码路径>/libcore/libip_compatible` | 无 |
| liblinkagesdk | `<aspace代码路径>/libcore/liblinkagesdk` | syslog |
| liblinuxbase | `<aspace代码路径>/libcore/liblinuxbase` | system.log |
| liblogc | `<aspace代码路径>/libcore/liblogc` | system.log |
| liblogcc | `<aspace代码路径>/libcore/liblogcc` | system.log |
| libpolicy | `<aspace代码路径>/libcore/libpolicy` | /hislog/vdclog/netseclog/seclog |
| librdb | `<aspace代码路径>/libcore/librdb` | system.log |
| librtwf | `<aspace代码路径>/libcore/librtwf` | system.log |
| librwini | `<aspace代码路径>/libcore/librwini` | 无 |
| libsession_client | `<aspace代码路径>/libcore/libsession_client` | system.log |
| libshellproxy_gcs | `<aspace代码路径>/libcore/libshellproxy_gcs` | system.log |
| libsinfor_xml | `<aspace代码路径>/libcore/libsinfor_xml` | 无 |
| libsodium | `<aspace代码路径>/libcore/libsodium` | 无 |
| libsslbasefunc | `<aspace代码路径>/libcore/libsslbasefunc` | /hislog/bugreport/new |
| libsslcgi | `<aspace代码路径>/libcore/libsslcgi` | /tmp/libsslcgi.log、system.log |
| libsslsecurity | `<aspace代码路径>/libcore/libsslsecurity` | system.log |
| libtcrdb | `<aspace代码路径>/libcore/libtcrdb` | system.log |
| libtogplat | `<aspace代码路径>/libcore/libtogplat` | system.log |
| libtool | `<aspace代码路径>/libcore/libtool` | 无 |
| libuser | `<aspace代码路径>/libcore/libuser` | system.log |
| libvdclog | `<aspace代码路径>/libcore/libvdclog` | /hislog/vdclog/netseclog/、logcount.sq3 |
| libvdi | `<aspace代码路径>/libcore/libvdi` | system.log |
| libwebfs | `<aspace代码路径>/libcore/libwebfs` | system.log |
| libs 预编译库 | `<aspace代码路径>/libs/` | system.log |
| share | `<aspace代码路径>/share/` | 无 |
| cgi_login | `<aspace代码路径>/web-cgi/cgi_login` | system.log（审计） |
| cgi_system | `<aspace代码路径>/web-cgi/cgi_system` | system.log |
| gcs_webui | `<aspace代码路径>/web-cgi/gcs/webui/cgi/gcs_webui` | system.log |
| gcs_crypto | `<aspace代码路径>/web-cgi/gcs/crypto` | system.log |
| libcgi_common | `<aspace代码路径>/web-cgi/lib/cgi-common-lib` | system.log |
| libtinycgi | `<aspace代码路径>/web-cgi/lib/libtinycgi` | system.log |
| mod_twf | `<aspace代码路径>/apache-ext/mod_twf_cluster` | system.log、AlarmLog |
| mod_ssl | `<aspace代码路径>/apache-ext/mod_ssl` | ssl_engine_log |
| mod_auth_kerb | `<aspace代码路径>/apache-ext/mod_auth_kerb-5.4` | kerb 日志 |
| mod_bw | `<aspace代码路径>/apache-ext/mod_bw` | system.log |
| mod_http_host_prevent | `<aspace代码路径>/apache-ext/mod_http_host_prevent` | REG_LOG（system.log） |
| mod_mvcon | `<aspace代码路径>/apache-ext/mod_mvcon` | system.log |
| mod_por_inject | `<aspace代码路径>/apache-ext/mod_por_inject` | ap_log_rerror |
| mod_reqtimeout | `<aspace代码路径>/apache-ext/mod_reqtimeout` | system.log |
| mod_stay_trace | `<aspace代码路径>/apache-ext/mod_stay_trace` | WRITELOG |
| mod_unique_id | `<aspace代码路径>/apache-ext/mod_unique_id` | system.log |
| php_cluster | `<aspace代码路径>/php_ext/sangfor/cluster` | system.log |
| php_strdes | `<aspace代码路径>/php_ext/sangfor/strdes` | system.log |
| php_svdi | `<aspace代码路径>/php_ext/sangfor/svdi` | system.log |
| php_ldap | `<aspace代码路径>/php_ext/open_source/ldap` | system.log |
| php_libsodium | `<aspace代码路径>/php_ext/open_source/libsodium-php-1.0.6` | system.log |
| php_yaml | `<aspace代码路径>/php_ext/open_source/pecl-file_formats-yaml-php5` | system.log |
| h323pro | `<aspace代码路径>/drivers/fw_modules/h323pro` | dmesg |
| imatch | `<aspace代码路径>/drivers/fw_modules/imatch` | dmesg |
| mselector | `<aspace代码路径>/drivers/fw_modules/mselect` | dmesg |
| qosdriver | `<aspace代码路径>/drivers/fw_modules/qosdriver` | dmesg |
| sfwlog | `<aspace代码路径>/drivers/fw_modules/sfwlog` | dmesg |
| snattarget | `<aspace代码路径>/drivers/fw_modules/snattarget` | dmesg |
| urlfilter | `<aspace代码路径>/drivers/fw_modules/urlfilter` | dmesg |
| ixgbe | `<aspace代码路径>/drivers/ixgbe` | dmesg |
| led_c3000 | `<aspace代码路径>/drivers/led_c3000` | dmesg |
| ssl_led | `<aspace代码路径>/drivers/ssl_led` | dmesg |
| ssl_snat | `<aspace代码路径>/drivers/ssl_snat` | dmesg |
| watchdog | `<aspace代码路径>/drivers/watchdog` | dmesg |
| watchdog_dota_C3558 | `<aspace代码路径>/drivers/watchdog_dota_C3558` | dmesg |
| watchdog_zhiwei_J3455 | `<aspace代码路径>/drivers/watchdog_zhiwei_J3455` | dmesg |
| aksk_util | `<aspace代码路径>/utils/aksk_util` | system.log |
| boa_tool | `<aspace代码路径>/utils/boa_tool` | system.log |
| check_disable_user | `<aspace代码路径>/utils/check_disable_user` | system.log |
| clear_message_queue | `<aspace代码路径>/utils/clear_message_queue` | 控制台 |
| clear_semaphore | `<aspace代码路径>/utils/clear_semaphore` | 控制台 |
| clear_shared_memory | `<aspace代码路径>/utils/clear_shared_memory` | 控制台 |
| convert_data | `<aspace代码路径>/utils/convert_data` | system.log |
| convert_log | `<aspace代码路径>/utils/convert_log` | system.log |
| convert_password | `<aspace代码路径>/utils/convert_password` | 控制台 |
| crt2dat | `<aspace代码路径>/utils/crt2dat` | system.log |
| device | `<aspace代码路径>/utils/device/c3000_hw_info_v1.2` | system.log |
| encrypt_str | `<aspace代码路径>/utils/encrypt_str` | system.log |
| ftpautobackup | `<aspace代码路径>/utils/ftpautobackup` | system.log |
| fwupdate | `<aspace代码路径>/utils/fwupdate` | system.log |
| getcertoid | `<aspace代码路径>/utils/getcertoid` | system.log |
| getclusinfo | `<aspace代码路径>/utils/getclusinfo` | system.log |
| importrule | `<aspace代码路径>/utils/importrule` | system.log |
| init_gwid | `<aspace代码路径>/utils/init_gwid` | system.log |
| integral_check | `<aspace代码路径>/utils/integral_check` | /var/rlog.txt |
| logtool | `<aspace代码路径>/utils/logtool` | system.log |
| lzo_compress | `<aspace代码路径>/utils/lzo_compress` | 控制台 |
| node_weight_ctl | `<aspace代码路径>/utils/node_weight_ctl` | syslog |
| online_grpindex_update | `<aspace代码路径>/utils/online_grpindex_update` | system.log |
| output_x86_debug_psw | `<aspace代码路径>/utils/output_x86_debug_psw` | 控制台 |
| pro_online_cluster | `<aspace代码路径>/utils/pro_online_cluster` | system.log |
| qdbconf | `<aspace代码路径>/utils/qdbconf` | system.log |
| rwini | `<aspace代码路径>/utils/rwini` | system.log |
| scancpu | `<aspace代码路径>/utils/scancpu` | system.log |
| sms_sender | `<aspace代码路径>/utils/sms_sender` | system.log |
| snmpoid | `<aspace代码路径>/utils/snmpoid` | system.log |
| sqlite3_copy | `<aspace代码路径>/utils/sqlite3_copy` | system.log |
| systemcallnoblock | `<aspace代码路径>/utils/systemcallnoblock` | 控制台 |
| tcmgrutil | `<aspace代码路径>/utils/tcmgrutil` | system.log |
| test_concurrent_tool | `<aspace代码路径>/utils/test_concurrent_tool` | system.log |
| testmailsnd | `<aspace代码路径>/utils/testmailsnd` | system.log |
| tpl_conv | `<aspace代码路径>/utils/tpl_conv` | system.log |
| twf_msg_util | `<aspace代码路径>/utils/twf_msg_util` | system.log |
| updpwdcheck | `<aspace代码路径>/utils/updpwdcheck` | 控制台 |
| updsnhelper | `<aspace代码路径>/utils/updsnhelper` | system.log |
| vdcloggen | `<aspace代码路径>/utils/vdcloggen` | syslog |
| vipsconf | `<aspace代码路径>/utils/vipsconf` | system.log |
| vm_run_on_vmp | `<aspace代码路径>/utils/vm_run_on_vmp` | system.log |
| webui 前端 | UDM_webui | system.log |
| webui 登录与权限 | UDM_webui/src/routers/、src/views/login/ | system.log |
| webui 业务页面 | UDM_webui/src/views/ | system.log |
| rootfs 模板 | udm-project/Package/ | system.log |
| 内核与业务编译 | udm-project/Makefile、devenvrc | make 输出 |
| SSU 升级打包 | udm-project/Upgrade/ | 构建输出 |
| 升级包内容 | udm-project/Upgrade/Step1/package/ | system.log |
| NewOS 跨版本升级 | udm-project/Upgrade/NewOS/ | system.log |

