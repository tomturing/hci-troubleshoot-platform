# VDC SQLite 数据库排障参考 (vdc_db)

> 生成时间：2026-09-16　|　设备 IP：10.70.12.150　|　数据库类型：SQLite3 (.sq3)
> 数据目录：`/sf/data`　|　共 **21** 个数据库文件，**586** 张表。

> SQLite 版本：`3.7.17`（`/bin/sqlite3`）。表列中的 P 表示主键（主键列为数据表中 `PRAGMA table_info` 的 pk 字段）。

## 排障速查

### 查询方法（设备自带 `/bin/sqlite3`，v3.7.17）

```bash
# 列出某个库的所有表
support_sqlite_schema（列出全部表）
# 查看某张表的数据（排障时建议加 LIMIT 避免全表输出）
SQL: SELECT * FROM svpnuser LIMIT 20;
# 查看建表语句（字段/索引/约束）
support_sqlite_schema（表 svpnuser）
```

### 常见排障需求 → 库表对照

| 排障需求 | 数据库 | 关键表 |
|----------|--------|--------|
| 用户 / 组 / 角色 / 授权关系 | `/sf/data/db/sqlite3/sslvpn.sq3` | `svpnuser`、`svpngroup`、`svpnrole`、`svpnrole_user`、`svpnrole_grp` |
| 用户自定义属性 | `/sf/data/db/sqlite3/sslvpn.sq3` | `svpncustom_user`、`svpncustom_grp` |
| 外部用户 / 域用户 | `/sf/data/db/sqlite3/sslvpn.sq3` | `extuser`、`external_grpolicy_domain_user` |
| 用户与虚拟机绑定关系 | `/sf/data/db/sqlite3/sslvpn.sq3` | `svpnvdi_vm_user`（`user_name` 与 `vm_id` 绑定）、`svpnvdi_vm_user_back` |
| 资源 / 资源组成员 / 地址 | `/sf/data/db/sqlite3/sslvpn.sq3` | `svpnrc`、`svpnrcgrp`、`svpnrc_addr`、`svpnrc_args` |
| 策略类（条件策略 / 访问授权 / 应用策略） | `/sf/data/db/sqlite3/sslvpn.sq3` | `condition_policy*`、`access_sec*`、`auth_sec*`、`external_grpolicy*` |
| 文件分发任务 | `/sf/data/db/sqlite3/sslvpn.sq3` | `file_delivery_task`、`file_delivery_task_vm`、`file_delivery_task_file` |
| 终端信息 / 分组 / 设置 | `/sf/data/db/sqlite3/tcdb.sq3` | `tcinfo`、`tcgrp`、`tcsetting`、`tc_bind_ip` |
| 授权（License） | `/sf/data/license_ng/license.sq3` | `license`、`history_license` |
| 任务调度 | `/sf/data/taskd/taskd.sq3` | `task` |
| 会话信息（缓存） | `/sf/data/dc/dcagent.sq3` | `session_info` |
| IP 业务 / 老版配置（IP段/认证服务器/通用配置） | `/sf/data/db/sqlite3/ipservice.sq3` | `svpn_ipsegment`、`svpnauthsvr`、`svpncfg`、`ubgeneral`、`svpnuser` |
| 系统运行状态/状态日志 | `/sf/data/db/sqlite3/sys_state_log.sq3`、`/sf/data/db/sqlite3/sys_state_log_ori.sq3` | 状态记录表 |
| 应用分层（AppStack） | `/sf/data/appstackmgrd/appstackmgrd.sq3` | `app_stack`、`app_stack_*` |
| 模板（VDI） | `/sf/data/tplmgrd/vdi_tpl.sq3` | 模板相关表 |
| 云对接 AK/SK | `/sf/data/cloudmgrd/cloud.sq3` | `cloud_aksk` |

### 注意事项

- `/sf/data/db/sqlite3/sqbackup3.sq3` 与 `/sf/data/db/sqlite3/sslvpn.sq3` 表结构一致，为业务配置备份库，排障时可用于比对数据一致性。
- `/sf/data/db/sqlite3/sslvpnfixcfg.sq3` 为修复/兼容配置库，含 `svpnuser`、`svpngroup` 等表。
- 读取数据库时若库正被业务进程写入（WAL 模式），建议只读查询并加 `LIMIT`，避免长事务影响业务。

## 数据库目录详解（sf/etc/db/sqlite3/）

`svpnlog_<IP>/sf/etc/db/sqlite3/` 是 **VDC 运行时的核心 sqlite 数据库目录**，所有 .sq3 文件由 DSH 使用 support_sqlite_schema / support_sqlite_query 只读查询。

> **重要版本说明**：**该目录仅在 5.9.6 之前版本导出**，5.9.6 及以后版本的日志包中不再包含此目录。若日志包中无此目录：先确认 VDC 版本——若为 5.9.6+ 版本，需通过其他途径（控制台接口、运行时命令）获取相应数据；若为 5.9.6 之前版本但目录缺失，则可能是导出问题或损坏。

### 数据库文件清单与常用查询

| 文件 | 用途 | 关键表 | 常用查询示例 |
|------|------|--------|------------|
| `sslvpn.sq3` | **主业务数据库（最重要）**，VDI/SSLVPN 全部业务配置与运行时数据，含 200+ 张表 | `svpnuser`（用户）、`svpngroup`（用户组）、`svpnrole`（角色）、`svpnvdi_vm`（虚拟机）、`svpnvdi_workstation`（工作站）、`svpnvdi_app_stack`（应用包）、`svpnvdi_app_assign`（应用分派）、`svpnvdi_acl_policy`（VDI ACL 策略）、`svpnrapp_server`（远程应用服务器）、`svpnrapps`（远程应用）、`condition_policy`（条件策略）、`educoursetable*`（课程表）、`vdisk`（虚拟磁盘）、`svpnauthsvr`（认证服务器）、`svpnrc`（资源）、`svpngrpolicy`（组策略）、`ctrl_admin_role`（管理员角色）、`ctrl_area`（区域）、`ldap_import_info`（LDAP导入信息）、`extuser`（外部用户） | `SQL: SELECT id,name,grpid,auth_type,datetime(lastlogin_time,'unixepoch','localtime') FROM svpnuser WHERE name='xxx';`<br>`SQL: SELECT id,name,vmid,host_id,state,datetime(lastlogontime,'unixepoch','localtime') t,late_user FROM svpnvdi_vm WHERE name LIKE '%研发%';` |
| `sslvpnfixcfg.sq3` | sslvpn **固化/默认配置**（出厂配置），表结构与 `ipservice.sq3` 几乎一致但数据通常为空（基线模板），用于对比当前生效配置与默认配置的差异 | 同 `ipservice.sq3` | `support_sqlite_schema（列出全部表）` |
| `ipservice.sq3` | **IP服务/接入控制固化配置**（与 `sslvpnfixcfg.sq3` 表结构一致），存放资源、角色、用户、组、ACL、DNS规则等固化层配置。运行时数据写入 `sslvpn.sq3`，固化配置留在 `ipservice.sq3` | `svpnuser` / `svpngroup` / `svpnrole` / `svpnrc` / `svpncfg` / `svpncustom` / `svpnauthsvr` / `svpnrole_authsec` / `svpnsso` / `svpn_dnsrule` / `svpn_ipsegment` / `ubdpinfo` / `ubgeneral` / `ubhttp` / `ctrl_rights` / `baserule_terminal` | `SQL: SELECT count(*) FROM svpngroup;`（通常返回基线数量） |
| `tcdb.sq3` | **TC/瘦终端数据库**，记录所有瘦终端设备信息、绑定关系、分组与设置 | `tcinfo`（终端信息：hardsn/devname/ipaddr/mac/state/sysversion/platform/grp_id/devrole/area_id 等，`hardsn` 为终端唯一标识）、`tcsetting`（终端设置）、`tcgrp`（终端分组）、`tc_bind_ip`、`tc_time_plan`、`exrights` | `SQL: SELECT id,hardsn,devname,ipaddr,mac,state,sysversion,grp_id FROM tcinfo WHERE hardsn='<SN>';` |
| `tcfeature.sq3` | TC 终端**盒子特征表** | `tc_feature`（sn/box_type/vga_type/client_feature 位图：bit0远程开机/bit1开关机计划/bit2wifi/bit3双屏/bit4终端认证）、`platform_infos` | `SQL: SELECT * FROM tc_feature WHERE sn='<SN>';` |
| `aksk.sq3` | **AK/SK 联动码数据库**（API 凭据），记录与其他深信服设备/云平台联动的 AccessKey/SecretKey | `aksk_info`（ak/sk/lastsk/client_id/domain/client_product/client_version/client_ip/bind_client_id/authority/expire_time/create_time，`create_flag`=0本地创建/1外部导入） | `SQL: SELECT ak,client_name,domain,datetime(expire_time,'unixepoch','localtime') FROM aksk_info;` |
| `appstack.sq3` | **应用包任务数据库**，记录 VDI 应用包制作/分派任务的执行明细 | `svpnvdi_task_item`（task_id/name/class_name/library_name/task_status/errno）、`svpnvdi_task_item_params`、`svpnvdi_task_item_relation`、`svpnvdi_task_params_map` | `SQL: SELECT task_id,name,task_status,errno FROM svpnvdi_task_item ORDER BY task_id DESC LIMIT 20;` |
| `rapp_server_state.sq3` | **远程应用服务器状态数据库**，记录远程应用服务器 CPU/内存/IO/会话数等运行时指标 | `server_state`（sid/time/cpu/memory/io/sessions）、`state_peak`（峰值）、`user_state` | `SQL: SELECT datetime(time,'unixepoch','localtime') t,cpu,memory,sessions FROM server_state WHERE sid=<id> ORDER BY time DESC LIMIT 20;` |
| `sys_state_log.sq3` | **系统状态历史日志**，用于排查系统资源瓶颈、在线用户峰值 | `sys_cpu`、`sys_con`（连接数）、`sys_flow`（流量）、`sys_cache`、`sys_route`、`sys_user`（在线用户：time/online_users/count）、`sys_undefine` | `SQL: SELECT datetime(time,'unixepoch','localtime') t,online_users,count FROM sys_user ORDER BY time DESC LIMIT 30;` |
| `sys_state_log_ori.sq3` | `sys_state_log.sq3` 的原始/归档版本，结构相同 | 同 `sys_state_log.sq3` | 同上 |
| `ldapdb.sq3` | **LDAP 密码缓存数据库**，缓存 LDAP 用户的认证密码以减少 LDAP 服务器压力 | `ldap_pwdcache`（id/authsvrid/username/password/last_auth_time） | `SQL: SELECT username,authsvrid,datetime(last_auth_time,'unixepoch','localtime') FROM ldap_pwdcache WHERE username='xxx';` |
| `message2iptun.sq3` | IP 隧道消息队列数据库 | `message`（id/opt/objid/ip） | `SQL: SELECT * FROM message;` |
| `user_suffix_update.sq3` | **用户后缀更新记录**，记录用户名/虚拟机名加后缀的变更历史（用于 AD 域/LDAP 同步场景） | `user_suffix_update`（pre_name/cur_name/suffix_enable/suffix/update_time/ldap_id/ldap_name/log_id/pre_vm_name/cur_vm_name） | `SQL: SELECT * FROM user_suffix_update ORDER BY update_time DESC LIMIT 20;` |

### 备份与临时文件

| 文件 | 说明 |
|------|------|
| `sqbackup0.sq3` / `sqbackup1.sq3` / `sqbackup2.sq3` | `sslvpn.sq3` 的滚动备份（每次约 1MB），表结构与 `sslvpn.sq3` 完全一致（206 张表），用于灾难恢复。分析配置历史变更时可对比备份与当前文件差异 |
| `sslvpn.sq3.bad` | `sslvpn.sq3` 损坏时的"坏文件"备份（约 1MB，时间戳早于当前 `sslvpn.sq3`），表结构与 `sslvpn.sq3` 一致，可用于回溯损坏前的状态 |
| `*.cplock` | 各数据库的"复制/写入锁"文件（如 `sslvpn.sq3.cplock`、`tcdb.sq3.cplock`）。通常 0 字节，仅作为进程间同步标识，**不要删除**。若数据库异常可检查对应 `.cplock` 是否被异常进程持有 |

### 常用查询场景

1. **查用户接入异常**：
   ```bash
   cd svpnlog_<IP>/sf/etc/db/sqlite3
   SQL: SELECT id,name,grpid,auth_type,datetime(lastlogin_time,'unixepoch','localtime') t,area_id FROM svpnuser WHERE name='<用户名>';
   ```

2. **查虚拟机分配/接入**：
   ```bash
   SQL: SELECT id,name,vmid,host_id,posid,state,datetime(lastlogontime,'unixepoch','localtime') t,late_user FROM svpnvdi_vm WHERE name='<VM名>' OR vmid='<VMID>';
   # state 含义：1=正常，3=已登录（参考代码 enum）
   ```

3. **查条件策略匹配**：
   ```bash
   SQL: SELECT id,name,enable,object_type,condition_type,action_type,ipgrp_id,grp_policy_id FROM condition_policy;
   SQL: SELECT * FROM svpnvdi_acl_policy WHERE name='<策略名>';
   ```

4. **查远程应用服务器**：
   ```bash
   SQL: SELECT id,name,host,port,user,grpid,uuid,vtpid,restore_mode FROM svpnrapp_server;
   SQL: SELECT datetime(time,'unixepoch','localtime') t,cpu,memory,sessions FROM server_state WHERE sid=<server_id> ORDER BY time DESC LIMIT 20;
   ```

5. **查瘦终端信息**：
   ```bash
   SQL: SELECT id,hardsn,devname,ipaddr,mac,state,sysversion,platform,grp_id,devrole,area_id FROM tcinfo WHERE hardsn='<终端SN>';
   SQL: SELECT sn,box_type,vga_type,client_feature FROM tc_feature WHERE sn='<SN>';
   # client_feature 位图：bit0远程开机 bit1开关机计划 bit2wifi bit3双屏 bit4终端认证
   ```

6. **查系统资源历史**（结合 `blackbox` 日志交叉验证）：
   ```bash
   SQL: SELECT datetime(time,'unixepoch','localtime') t,online_users,count FROM sys_user ORDER BY time DESC LIMIT 30;
   SQL: SELECT datetime(time,'unixepoch','localtime') t,* FROM sys_cpu ORDER BY time DESC LIMIT 10;
   ```

7. **查 LDAP 同步状态**：
   ```bash
   SQL: SELECT username,authsvrid,datetime(last_auth_time,'unixepoch','localtime') t FROM ldap_pwdcache WHERE username='<用户名>';
   SQL: SELECT * FROM ldap_import_info;
   SQL: SELECT pre_name,cur_name,suffix,datetime(update_time,'unixepoch','localtime') t,ldap_name FROM user_suffix_update ORDER BY update_time DESC LIMIT 20;
   ```

8. **查 AK/SK 联动**：
   ```bash
   SQL: SELECT ak,client_name,client_product,client_ip,bind_client_id,domain,datetime(create_time,'unixepoch','localtime') ct,datetime(expire_time,'unixepoch','localtime') et,create_flag FROM aksk_info;
   ```

9. **查应用包任务**：
   ```bash
   SQL: SELECT task_id,name,task_status,errno,description FROM svpnvdi_task_item ORDER BY task_id DESC LIMIT 20;
   SQL: SELECT id,group_id,appstack_pid,status,reference,storage_pos_uuid,datetime(time,'unixepoch','localtime') t FROM svpnvdi_app_stack;
   # status：-3正在复制 -2|-1正在制作 0完成未发布 1测试中 2已发布 3删除 4出错
   ```

10. **对比备份恢复**（当 `sslvpn.sq3` 损坏或怀疑配置被异常修改时）：
    ```bash
    SQL: SELECT id,name,grpid FROM svpnuser WHERE id=<uid>; > cur.txt
    SQL: SELECT id,name,grpid FROM svpnuser WHERE id=<uid>; > bak.txt
    diff cur.txt bak.txt
    # 若 sslvpn.sq3 损坏，可参考 sslvpn.sq3.bad 或 sqbackup*.sq3 回溯
    ```

### 注意事项

1. **`sslvpn.sq3` 是最重要的库**：206 张表覆盖 VDI 几乎所有业务（用户/组/角色/VM/工作站/应用包/远程应用/课程表/ACL/条件策略/认证服务器/资源/组策略/区域/LDAP同步等），分析 VDI 业务问题几乎都绕不开它。
2. **时间戳字段统一为 unix 时间**（INTEGER 类型），查询时务必用 `datetime(<field>,'unixepoch','localtime')` 转换为本地时区可读时间（VDC 默认 +8 时区）。
3. **`ipservice.sq3` 与 `sslvpnfixcfg.sq3` 表结构几乎一致**，都是固化/出厂配置层；运行时数据写入 `sslvpn.sq3`。分析当前生效配置查 `sslvpn.sq3`，分析出厂默认查 `sslvpnfixcfg.sq3` 或 `ipservice.sq3`。
4. **`*.cplock` 是锁文件**，0 字节，非数据文件，仅用于进程同步。若数据库"卡死"可检查锁是否被异常持有，但不要直接删除。
5. **`sslvpn.sq3.bad` 是损坏前的备份**：若出现且时间戳较早，说明 `sslvpn.sq3` 曾发生过损坏重置，可能造成数据丢失，排查"用户/VM 配置莫名消失"类问题时要重点对比。
6. **`sqbackup0/1/2.sq3` 是滚动备份**：三个文件大小一致（约 1MB），按时间顺序保留 3 份。若当前 `sslvpn.sq3` 数据异常，可对比备份定位变更点。
7. **不要直接修改这些数据库**：分析时只读查询即可。若需修改应通过 VDC 控制台或对应 go 模块的接口，直接改库可能破坏一致性（特别是 `sslvpn.sq3` 有 200+ 张关联表）。
8. **表结构查看**：使用 support_sqlite_schema 查看表/字段 DDL 与注释。
9. **集群一致性**：集群各节点的 `sslvpn.sq3` 应通过 `clusterd` 同步保持一致（参见 `sf/etc/sangfor/ssl/clusterd/cfgsynclist.conf`），若发现节点间数据不一致需排查集群同步问题。
10. **数据库与日志关联**：`sslvpn.sq3.svpnuser.lastlogin_time` 对应 `sf/log/persistence/seclog/<日期>.sq3` 中的登录日志，分析用户登录异常时需交叉比对数据库记录与日志记录。

## 目录

- [数据库目录详解（sf/etc/db/sqlite3/）](#数据库目录详解sfetcdbsqlite3)
- [appstackmgrd/appstackmgrd.sq3](#1-appstackmgrdappstackmgrdsq3)
- [appstore/appstore.sq3](#2-appstoreappstoresq3)
- [cloudmgrd/cloud.sq3](#3-cloudmgrdcloudsq3)
- [cloudmgrd/image.sq3](#4-cloudmgrdimagesq3)
- [cloudmgrd/vtp_aksk.sq3](#5-cloudmgrdvtp-aksksq3)
- [db/sqlite3/aksk.sq3](#6-dbsqlite3aksksq3)
- [db/sqlite3/ipservice.sq3](#7-dbsqlite3ipservicesq3)
- [db/sqlite3/ldapdb.sq3](#8-dbsqlite3ldapdbsq3)
- [db/sqlite3/sqbackup3.sq3](#9-dbsqlite3sqbackup3sq3)
- [db/sqlite3/sslvpnfixcfg.sq3](#10-dbsqlite3sslvpnfixcfgsq3)
- [db/sqlite3/sslvpn.sq3](#11-dbsqlite3sslvpnsq3)
- [db/sqlite3/sys_state_log_ori.sq3](#12-dbsqlite3sys-state-log-orisq3)
- [db/sqlite3/sys_state_log.sq3](#13-dbsqlite3sys-state-logsq3)
- [db/sqlite3/tcdb.sq3](#14-dbsqlite3tcdbsq3)
- [dc/dcagent.sq3](#15-dcdcagentsq3)
- [dfwmgrd/dfwmgrd_server.sq3](#16-dfwmgrddfwmgrd-serversq3)
- [dfwmgrd/dfwmgrd.sq3](#17-dfwmgrddfwmgrdsq3)
- [license_ng/license.sq3](#18-license-nglicensesq3)
- [taskd/taskd.sq3](#19-taskdtaskdsq3)
- [tplmgrd/vdi_tpl.sq3](#20-tplmgrdvdi-tplsq3)
- [vdagentd/printer_config.sq3](#21-vdagentdprinter-configsq3)

## 1. appstackmgrd/appstackmgrd.sq3

**完整路径**：`/sf/data/appstackmgrd/appstackmgrd.sq3`

**表数量**：5

### 表 `app_stack`
> 记录数 0 | 列(37)：`id` INTEGER NOT NULL | `name` VARCHAR (128) NOT NULL | `vtpctrl_id` INTEGER NOT NULL | `record_tpl_id` INTEGER NOT NULL | `record_tpl_ver_id` INTEGER NOT NULL | `os_version` text | `description` text | `appstack_version_id` INTEGER | `last_appstack_version_id` INTEGER | `max_version` INTEGER | `status` INTEGER | `abnomal_msg` text | `storage_id` VARCHAR(128) DEFAULT '' | `storage_name` VARCHAR(256) DEFAULT '' | `size` INTEGER DEFAULT 0 | `vdisk_id` INTEGER DEFAULT 0 | `pos_host_id` VARCHAR(32) NOT NULL | `pos_file_id` VARCHAR(32) | `operating_pos_name` VARCHAR(256) | `storage_pos_id` VARCHAR(256) NOT NULL | `storage_pos_name` VARCHAR(256) | `network_id` VARCHAR(256) NOT NULL | `network_name` VARCHAR(256) | `ipv4_addr_mode` INTEGER | `ipv4_addr` VARCHAR(46) | `ipv4_sub_netmask` VARCHAR(46) | `ipv4_gateway` VARCHAR(46) | `ipv4_nameserver` VARCHAR(46) | `ipv4_reserve_nameserver` VARCHAR(46) | `ipv6_addr_mode` INTEGER DEFAULT 0 | `ipv6_addr` VARCHAR(46) DEFAULT '' | `ipv6_gateway` VARCHAR(46) DEFAULT '' | `ipv6_nameserver` VARCHAR(46) DEFAULT '' | `ipv6_reserve_nameserver` VARCHAR(46) DEFAULT '' | `ipv6_subnet_prefix` INTEGER DEFAULT 0 | `create_time` INTEGER DEFAULT -1 | `update_time` INTEGER DEFAULT -1

### 表 `app_stack_app_info`
> 记录数 0 | 列(8)：`id` INTEGER NOT NULL | `appstack_version_id` INTEGER | `name` VARCHAR(96) NOT NULL | `install_date` VARCHAR(64) DEFAULT '' | `version` VARCHAR(260) NOT NULL | `publisher` VARCHAR(260) NOT NULL | `install_location` VARCHAR(260) NOT NULL | `create_time` INTEGER DEFAULT -1

### 表 `app_stack_assign`
> 记录数 0 | 列(4)：`vdc_vm_id` INTEGER NOT NULL | `appstack_id` INTEGER NOT NULL | `appstack_version_id` INTEGER DEFAULT 0 | `create_time` INTEGER DEFAULT -1

### 表 `app_stack_record_vm`
> 记录数 0 | 列(29)：`id` INTEGER NOT NULL | `name` VARCHAR (128) NOT NULL | `appstack_id` INTEGER NOT NULL | `vtpctrl_id` INTEGER NOT NULL | `tpl_id` INTEGER NOT NULL | `tpl_ver_id` INTEGER NOT NULL | `vtp_vm_id` VARCHAR(40) DEFAULT '' | `randomkey` INTEGER NOT NULL | `pos_host_id` VARCHAR(32) NOT NULL | `pos_file_id` VARCHAR(32) | `operating_pos_name` VARCHAR(256) | `storage_pos_id` VARCHAR(256) NOT NULL | `storage_pos_name` VARCHAR(256) | `network_id` VARCHAR(256) NOT NULL | `network_name` VARCHAR(256) | `ipv4_addr_mode` INTEGER | `ipv4_addr` VARCHAR(46) | `ipv4_sub_netmask` VARCHAR(46) | `ipv4_gateway` VARCHAR(46) | `ipv4_nameserver` VARCHAR(46) | `ipv4_reserve_nameserver` VARCHAR(46) | `ipv6_addr_mode` INTEGER DEFAULT 0 | `ipv6_addr` VARCHAR(46) DEFAULT '' | `ipv6_gateway` VARCHAR(46) DEFAULT '' | `ipv6_nameserver` VARCHAR(46) DEFAULT '' | `ipv6_reserve_nameserver` VARCHAR(46) DEFAULT '' | `ipv6_subnet_prefix` INTEGER DEFAULT 0 | `create_time` INTEGER DEFAULT -1 | `update_time` INTEGER DEFAULT -1

### 表 `app_stack_version`
> 记录数 0 | 列(13)：`id` INTEGER NOT NULL | `vdisk_id` INTEGER DEFAULT 0 | `appstack_id` INTEGER NOT NULL | `version` INTEGER | `pid` INTEGER NOT NULL | `size` INTEGER DEFAULT 0 | `status` INTEGER | `status_desc` text | `last_status` INTEGER | `record_status` INTEGER | `record_tpl_id` INTEGER NOT NULL | `create_time` INTEGER DEFAULT -1 | `update_time` INTEGER DEFAULT -1

## 2. appstore/appstore.sq3

**完整路径**：`/sf/data/appstore/appstore.sq3`

**表数量**：9

### 表 `file_delivery_task`
> 记录数 0 | 列(13)：`id` INTEGER NOT NULL | `name` VARCHAR (96) NOT NULL DEFAULT '' | `note` VARCHAR (96) NOT NULL DEFAULT '' | `delivery_path` VARCHAR (780) NOT NULL DEFAULT '' | `policy` INTEGER NOT NULL DEFAULT 0 | `time` INTEGER NOT NULL DEFAULT 0 | `loop` INTEGER NOT NULL DEFAULT 0 | `create_time` INTEGER NOT NULL DEFAULT 0 | `start_time` INTEGER NOT NULL DEFAULT 0 | `end_time` INTEGER NOT NULL DEFAULT 0 | `status` INTEGER NOT NULL DEFAULT 0 | `create_user` VARCHAR (96) NOT NULL DEFAULT '' | `enable` INTEGER DEFAULT 1

### 表 `file_delivery_task_file`
> 记录数 0 | 列(8)：`task_id` INTEGER NOT NULL | `file_id` INTEGER NOT NULL | `version_id` INTEGER NOT NULL DEFAULT -1 | `name` VARCHAR (96) NOT NULL DEFAULT '' | `type` INTEGER NOT NULL DEFAULT 0 | `version` VARCHAR (32) NOT NULL DEFAULT '' | `note` VARCHAR (96) NOT NULL DEFAULT '' | `os` INTEGER NOT NULL DEFAULT 0

### 表 `file_delivery_task_vm`
> 记录数 0 | 列(10)：`vmid` INTEGER NOT NULL DEFAULT 0 | `task_id` INTEGER NOT NULL DEFAULT 0 | `start_time` - NOT NULL DEFAULT 0 | `end_time` INTEGER NOT NULL DEFAULT 0 | `status` INTEGER NOT NULL DEFAULT 0 | `vm_name` VARCHAR NOT NULL DEFAULT '' | `message` VARCHAR (256) NOT NULL DEFAULT '' | `dispatch` INTEGER NOT NULL DEFAULT 0 | `heartbeat` INTEGER NOT NULL DEFAULT 0 | `last_exec_time` INTEGER DEFAULT 0

### 表 `file_manager_file`
> 记录数 0 | 列(12)：`id` INTEGER | `name` VARCHAR (96) NOT NULL DEFAULT '' | `note` VARCHAR (96) NOT NULL DEFAULT '' | `grpid` INTEGER NOT NULL DEFAULT -1 | `type` INTEGER NOT NULL DEFAULT 0 | `publish_to_store` INTEGER NOT NULL DEFAULT 0 | `bind_type` INTEGER NOT NULL DEFAULT 0 | `version_id` INTEGER NOT NULL DEFAULT -1 | `icon` VARCHAR (256) NOT NULL DEFAULT '' | `icon_md5` VARCHAR (32) NOT NULL DEFAULT '' | `publisher` VARCHAR (96) NOT NULL DEFAULT '' | `file_permission` INTEGER DEFAULT 0

### 表 `file_manager_group`
> 记录数 1 | 列(3)：`id` INTEGER NOT NULL | `name` VARCHAR (96) NOT NULL DEFAULT '' | `note` VARCHAR (96) NOT NULL DEFAULT ''

### 表 `file_manager_user`
> 记录数 0 | 列(2)：`file_id` INTEGER NOT NULL | `user_id` INTEGER NOT NULL

### 表 `file_manager_user_group`
> 记录数 0 | 列(2)：`file_id` INTEGER NOT NULL | `group_id` INTEGER NOT NULL

### 表 `file_manager_version`
> 记录数 0 | 列(13)：`id` INTEGER NOT NULL | `file_id` INTEGER NOT NULL | `server_file_name` VARCHAR (780) NOT NULL DEFAULT '' | `version` VARCHAR (32) NOT NULL DEFAULT '' | `os` INTEGER NOT NULL DEFAULT 0 | `size` INTEGER NOT NULL DEFAULT 0 | `md5` VARCHAR (32) NOT NULL DEFAULT '' | `create_time` INTEGER NOT NULL DEFAULT 0 | `install_parameter` VARCHAR (300) NOT NULL DEFAULT '' | `install_type` INTEGER NOT NULL DEFAULT 0 | `install_exec_name` VARCHAR (780) NOT NULL DEFAULT '' | `uninstall_type` INTEGER NOT NULL DEFAULT 0 | `uninstall_exec_name` VARCHAR (780) NOT NULL DEFAULT ''

### 表 `file_manager_vm`
> 记录数 0 | 列(2)：`file_id` INTEGER NOT NULL | `vmid` INTEGER NOT NULL

## 3. cloudmgrd/cloud.sq3

**完整路径**：`/sf/data/cloudmgrd/cloud.sq3`

**表数量**：1

### 表 `cloud_aksk`
> 记录数 1 | 列(3)：`sn_owner_id` text | `access_key` text | `secret_key` text

## 4. cloudmgrd/image.sq3

**完整路径**：`/sf/data/cloudmgrd/image.sq3`

**表数量**：4

### 表 `base_image_info`
> 记录数 0 | 列(8)：`id` INTEGER NOT NULL | `uuid` VARCHAR(64) NOT NULL | `imageid` VARCHAR(64) NOT NULL | `dataid` VARCHAR(64) NOT NULL | `description` VARCHAR(256) | `vtpid` INTEGER NOT NULL | `create_time` INTEGER NOT NULL | `capacity` INTEGER NOT NULL

### 表 `customattr`
> 记录数 0 | 列(5)：`id` INTEGER NOT NULL | `imageid` VARCHAR(64) NOT NULL | `key` VARCHAR(256) NOT NULL | `value` VARCHAR(256) NOT NULL | `update_time` INTEGER NOT NULL

### 表 `customattr_mgr`
> 记录数 0 | 列(4)：`id` INTEGER NOT NULL | `imageid` VARCHAR(64) | `status` INTEGER NOT NULL | `message` VARCHAR(256)

### 表 `image_info`
> 记录数 0 | 列(10)：`id` INTEGER NOT NULL | `imageid` VARCHAR(64) NOT NULL | `dataid` VARCHAR(64) NOT NULL | `description` VARCHAR(256) | `create_time` INTEGER NOT NULL | `status` INTEGER DEFAULT 1 | `image_type` INTEGER DEFAULT 1 | `origin_imageid` VARCHAR(64) NOT NULL | `active` INTEGER DEFAULT 1 | `available_status` VARCHAR(64) NOT NULL

## 5. cloudmgrd/vtp_aksk.sq3

**完整路径**：`/sf/data/cloudmgrd/vtp_aksk.sq3`

**表数量**：1

### 表 `aksk_info`
> 记录数 0 | 列(16)：`id` INTEGER | `vtp_id` INTEGER NOT NULL | `ak` VARCHAR(64) NOT NULL | `sk` VARCHAR(128) NOT NULL | `client_id` VARCHAR(64) NOT NULL | `domain` VARCHAR(32) NOT NULL | `client_name` VARCHAR(128) | `client_product` VARCHAR(128) NOT NULL | `client_version` VARCHAR(128) NOT NULL | `client_ip` VARCHAR(256) NOT NULL | `bind_client_id` VARCHAR(64) NOT NULL | `authority` VARCHAR(32) | `extented` VARCHAR(256) | `aksk_desc` VARCHAR(256) | `support_version` VARCHAR(256) | `create_time` INTEGER NOT NULL DEFAULT 0

## 6. db/sqlite3/aksk.sq3

**完整路径**：`/sf/data/db/sqlite3/aksk.sq3`

**表数量**：1

### 表 `aksk_info`
> 记录数 0 | 列(22)：`id` INTEGER | `ak` VARCHAR(64) NOT NULL | `sk` VARCHAR(64) NOT NULL | `lastsk` VARCHAR(64) | `client_id` VARCHAR(64) NOT NULL | `domain` VARCHAR(32) NOT NULL | `client_name` VARCHAR(128) | `client_product` VARCHAR(128) NOT NULL | `client_version` VARCHAR(128) NOT NULL | `client_ip` VARCHAR(256) NOT NULL | `bind_client_id` VARCHAR(64) NOT NULL | `authority` VARCHAR(32) | `extented` VARCHAR(256) | `desc` VARCHAR(256) | `support_version` VARCHAR(256) | `sub_version` VARCHAR(256) | `https_port` INTEGER | `create_time` INTEGER NOT NULL DEFAULT 0 | `expire_time` INTEGER NOT NULL DEFAULT 0 | `create_flag` INTEGER NOT NULL DEFAULT 1 | `bind_client_ip` VARCHAR (16) DEFAULT '' | `bind_client_product` VARCHAR (128) DEFAULT ''

## 7. db/sqlite3/ipservice.sq3

**完整路径**：`/sf/data/db/sqlite3/ipservice.sq3`

**表数量**：28

### 表 `autorule`
> 记录数 0 | 列(4)：`id` INTEGER | `domain` VARCHAR(255) | `note` VARCHAR(255) | `ruleopt` CHAR(1) DEFAULT '1'

### 表 `baserule_terminal`
> 记录数 0 | 列(2)：`baseruleid` INTEGER NOT NULL | `terminalid` INTEGER NOT NULL

### 表 `ctrl_rights`
> 记录数 0 | 列(4)：`ctrl_id` INTEGER NOT NULL | `rid` INTEGER NOT NULL | `rtype` INTEGER NOT NULL | `rflag` CHAR(1) DEFAULT '0'

### 表 `svpn_dnsrule`
> 记录数 0 | 列(3)：`id` integer | `rules_name` nvarchar(256) | `rules_description` nvarchar(32)

### 表 `svpn_ipsegandgroup`
> 记录数 0 | 列(3)：`no` integer | `ipno` integer | `ipgroupid` integer

### 表 `svpn_ipsegment`
> 记录数 1 | 列(5)：`ipno` integer | `ipbegin` integer(50) | `ipend` integer(50) | `ipname` varchar(50) | `BindingNodeName` char(32) DEFAULT ''

### 表 `svpnauthsvr`
> 记录数 0 | 列(31)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `authtype` INTEGER NOT NULL | `host` VARCHAR(48) | `port` INTEGER | `timeout` INTEGER | `enable` INTEGER | `r_secret` VARCHAR(48) | `r_method` INTEGER | `l_userdn` VARCHAR(510) | `l_userfilter` VARCHAR(126) | `l_userflag` VARCHAR(126) | `l_admin` VARCHAR(126) | `l_adminpass` VARCHAR(48) | `l_oneleve` INTEGER | `charset` VARCHAR(14) | `grpid` INTEGER | `r_makegroup` integer | `r_mobileid` INTEGER DEFAULT -1 | `r_mobilesubid` INTEGER DEFAULT -1 | `r_ipid` INTEGER DEFAULT -1 | `r_ipsubid` INTEGER DEFAULT -1 | `r_ipmaskid` INTEGER DEFAULT -1 | `r_ipmasksubid` INTEGER DEFAULT -1 | `l_mobilename` char(126) | `l_ipname` char(126) | `l_ipmaskname` char(126) | `l_bind_rc_param` INTEGER DEFAULT 0 | `l_bindrc_attr` char(512) | `l_rcgroup_id` INTEGER DEFAULT -1

### 表 `svpncfg`
> 记录数 29 | 列(4)：`fmodule` nvarchar(32) NOT NULL | `fsection` nvarchar(32) NOT NULL | `fcfgname` nvarchar(32) NOT NULL | `fcfgvalue` nvarchar(512)

### 表 `svpncustom`
> 记录数 1 | 列(4)：`page_title` VARCHAR(300) | `page_logo` VARCHAR(20) | `page_msg` VARCHAR(3072) | `page_color` VARCHAR(8)

### 表 `svpngroup`
> 记录数 3 | 列(30)：`id` INTEGER | `name` VARCHAR(156) NOT NULL | `note` VARCHAR(96) | `auth_type` INTEGER NOT NULL DEFAULT 0 | `auth_methods` INTEGER | `expire` INTEGER | `time_name` VARCHAR[32] | `max_users` INTEGER | `attributes` INTEGER | `is_special` INTEGER DEFAULT 0 | `ext_auth_id` INTEGER DEFAULT 0 | `auth_attr` varchar(50) | `defaultrcid` INTEGER DEFAULT NULL | `enablessltray` INTEGER DEFAULT 0 | `token_svr_id` INTEGER DEFAULT 0 | `bind_childou` VARCHAR(1) | `bind_ou` VARCHAR(1024) | `pgrpid` INTEGER DEFAULT 0 | `b_inherit_pattr` char(1) DEFAULT '1' | `b_inherit_prole` char(1) DEFAULT '1' | `b_force_inherit_auth` char(1) DEFAULT '0' | `b_force_bw_and_session` CHAR(1) DEFAULT '0' | `b_global_appsession` CHAR(1) DEFAULT '1' | `b_bandwidth_ctrl` CHAR(1) DEFAULT '0' | `send_bandwidth` INTEGER DEFAULT 0 | `recv_bandwidth` INTEGER DEFAULT 0 | `app_max_sessions` INTEGER DEFAULT 0 | `timeout` INTEGER DEFAULT 0 | `not_login_time` INTEGER DEFAULT 0 | `is_global_attr` INTEGER DEFAULT 0

### 表 `svpnipallrc`
> 记录数 2 | 列(22)：`id` INTEGER NOT NULL | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `type` INTEGER | `protocol` INTEGER | `service` VARCHAR(96) | `host_from` VARCHAR(254) | `host_to` VARCHAR(254) | `port_from` INTEGER | `port_to` INTEGER | `hide` INTEGER | `app_path` VARCHAR(360) | `use_sso` INTEGER DEFAULT 0 | `rc_grp_id` integer DEFAULT 0 | `rc_sort_id` integer DEFAULT 99999 | `rc_logo` varchar(20) | `load_balance` VARCHAR(1) DEFAULT 0 | `use_ub` INTEGER DEFAULT 0 | `is_app_recursion` VARCHAR(1) DEFAULT 0 | `is_enable_lockfile` VARCHAR(1) DEFAULT 0 | `lock_proc_name` VARCHAR(256) DEFAULT '' | `lock_proc_md5` VARCHAR(33) DEFAULT ''

### 表 `svpnlockfilelist`
> 记录数 0 | 列(3)：`rcid` INTEGER DEFAULT 0 | `lock_file_name` VARCHAR(256) DEFAULT '' | `lock_file_md5` VARCHAR(33) DEFAULT ''

### 表 `svpnrc`
> 记录数 2 | 列(22)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `type` INTEGER | `protocol` INTEGER | `service` VARCHAR(96) | `host_from` VARCHAR(254) | `host_to` VARCHAR(254) | `port_from` INTEGER | `port_to` INTEGER | `hide` INTEGER | `app_path` VARCHAR(720) | `use_sso` INTEGER DEFAULT 0 | `rc_grp_id` integer DEFAULT 0 | `rc_sort_id` integer DEFAULT 99999 | `rc_logo` varchar(20) | `load_balance` VARCHAR(1) DEFAULT 0 | `use_ub` INTEGER DEFAULT 0 | `is_app_recursion` VARCHAR(1) DEFAULT 0 | `is_enable_lockfile` VARCHAR(1) DEFAULT 0 | `lock_proc_name` VARCHAR(256) DEFAULT '' | `lock_proc_md5` VARCHAR(33) DEFAULT ''

### 表 `svpnrc_args`
> 记录数 0 | 列(3)：`rcid` integer NOT NULL | `arg_name` varchar(50) NOT NULL | `arg_value` varchar(300) NOT NULL

### 表 `svpnrcgrp`
> 记录数 2 | 列(8)：`id` INTEGER | `name` VARCHAR(96) | `note` VARCHAR(96) | `show_type` char(1) DEFAULT 0 | `is_show_note` char(1) DEFAULT 0 | `logo_width` INTEGER DEFAULT 0 | `logo_height` INTEGER DEFAULT 0 | `load_balance` VARCHAR(1) DEFAULT 0

### 表 `svpnrole`
> 记录数 0 | 列(4)：`id` INTEGER | `name` VARCHAR(156) NOT NULL | `note` VARCHAR(96) | `role_type` INTEGER DEFAULT 0

### 表 `svpnrole_authsec`
> 记录数 0 | 列(2)：`roleid` INTEGER NOT NULL | `secid` INTEGER NOT NULL

### 表 `svpnrole_grp`
> 记录数 0 | 列(2)：`roleid` INTEGER NOT NULL | `grpid` INTEGER NOT NULL

### 表 `svpnrole_rc`
> 记录数 0 | 列(2)：`roleid` INTEGER NOT NULL | `rcid` INTEGER NOT NULL

### 表 `svpnrole_rcgrp`
> 记录数 0 | 列(2)：`roleid` INTEGER | `rcgrpid` INTEGER

### 表 `svpnrole_sec`
> 记录数 0 | 列(2)：`roleid` INTEGER NOT NULL | `secid` INTEGER NOT NULL

### 表 `svpnrole_user`
> 记录数 0 | 列(2)：`roleid` INTEGER NOT NULL | `userid` INTEGER NOT NULL

### 表 `svpnsso`
> 记录数 0 | 列(4)：`userid` INTEGER | `rcid` INTEGER | `ssouser` VARCHAR(96) | `ssopwd` VARCHAR(96)

### 表 `svpntpl`
> 记录数 1 | 列(2)：`tpl_id` INTEGER | `cur_style` INTEGER NOT NULL DEFAULT 1

### 表 `svpnuser`
> 记录数 0 | 列(31)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `passwd` VARCHAR(96) | `phone` VARCHAR(20) | `cert_sn` VARCHAR(100) | `grpid` INTEGER NOT NULL DEFAULT -1 | `crypto_key` char(16) | `allocateip` integer DEFAULT 0 | `is_inherit_attr` char(1) DEFAULT 1 | `auth_methods` INTEGE DEFAULT 0 | `auth_type` INTEGER NOT NULL DEFAULT 0 | `ext_auth_id` INTERGER | `expire` INTEGER | `time_name` VARCHAR(32) | `attributes` INTEGER | `pwd_last_change` INTEGER DEFAULT 0 | `defaultrcid` INTEGER DEFAULT NULL | `enablessltray` INTEGER DEFAULT 0 | `token_svr_id` INTEGER DEFAULT 0 | `isfirst` char(1) DEFAULT 1 | `b_global_appsession` CHAR(1) DEFAULT '1' | `b_bandwidth_ctrl` CHAR(1) DEFAULT '0' | `send_bandwidth` INTEGER DEFAULT 0 | `recv_bandwidth` INTEGER DEFAULT 0 | `app_max_sessions` INTEGER DEFAULT 0 | `timeout` INTEGER DEFAULT 0 | `lastlogin_time` INTEGER DEFAULT 0 | `not_login_time` INTEGER DEFAULT 0 | `last_active_time` INTEGER DEFAULT 1262245219 | `is_global_attr` INTEGER DEFAULT 0

### 表 `ubdpinfo`
> 记录数 0 | 列(6)：`rcid` INTEGER DEFAULT 0 | `ubprotocol` varchar(1) DEFAULT -1 | `ubcharset` varchar(1) DEFAULT 0 | `ubdllpath` varchar(260) DEFAULT 'DefaultParser.dll' | `ubdllmd5` varchar(64) | `note` VARCHAR(1024)

### 表 `ubgeneral`
> 记录数 0 | 列(6)：`rcid` INTEGER DEFAULT 0 | `head` VARCHAR(512) | `offsetstr` VARCHAR(10) | `offset` INTEGER DEFAULT 0 | `namesize` INTEGER DEFAULT 0 | `endstr` VARCHAR(10)

### 表 `ubhttp`
> 记录数 0 | 列(4)：`rcid` INTEGER DEFAULT 0 | `host` INTEGER DEFAULT -1 | `path` VARCHAR(508) | `name` VARCHAR(96)

## 8. db/sqlite3/ldapdb.sq3

**完整路径**：`/sf/data/db/sqlite3/ldapdb.sq3`

**表数量**：1

### 表 `ldap_pwdcache`
> 记录数 0 | 列(5)：`id` INTEGER | `authsvrid` INTEGER | `username` VARCHAR(96) | `password` VARCHAR(96) | `last_auth_time` INTEGER DEFAULT strftime('%s','now')

## 9. db/sqlite3/sqbackup3.sq3

**完整路径**：`/sf/data/db/sqlite3/sqbackup3.sq3`

**表数量**：215（与 `db/sqlite3/sslvpn.sq3` **逐字节相同**，不重复展开；表结构定义见该节）

**表名清单（可 grep）**：`access_sec`、`access_sec_grp`、`access_sec_rule`、`access_sec_user`、`apprules_group`、`apprules_grp_policy`、`apprules_policy`、`apprules_record`、`aspace_feature_mgr_conf`、`auth_sec`、`auth_sec_role`、`auth_sec_rule`、`baserule_terminal`、`browser_redirect_rules`、`browser_redirect_url`、`condition_policy`、`condition_policy_acl`、`condition_policy_dfw`、`condition_policy_domain_user`、`condition_policy_grp`、`condition_policy_ou`、`condition_policy_sec_group`、`condition_policy_user`、`condition_policy_vm`、`ctrl_admin_area`、`ctrl_admin_ip_limit`、`ctrl_admin_role`、`ctrl_area`、`ctrl_area_rc`、`ctrl_authority`、`ctrl_rights`、`ctrl_role`、`ctrl_role_authority`、`dir_redirect_info`、`educoursetable`、`educoursetable_course`、`educoursetable_free`、`educoursetable_interim`、`educoursetable_plan`、`educoursetable_rc`、`educoursetable_rcgrp`、`educoursetable_template`、`educoursetable_time`、`external_app_policy_map`、`external_apprules_grp_policy`、`external_apprules_policy`、`external_browser_redirect_rules`、`external_browser_redirect_url`、`external_dir_redirect_info`、`external_file_export_cfg`、`external_flashfilter`、`external_flashredirect`、`external_grpolicy`、`external_grpolicy_domain_user`、`external_grpolicy_grp`、`external_grpolicy_ou`、`external_grpolicy_sec_group`、`external_grpolicy_user`、`external_grpolicy_vm`、`external_rapppolicy_iplist`、`external_rapppolicy_ipmap`、`external_rapppolicy_storages`、`external_upm_start_with_system_info`、`external_upm_store`、`external_usbmaplist`、`external_user_profile_rule`、`external_videolist`、`extuser`、`file_export_cfg`、`ip_group`、`ip_segment`、`ldap_import_dn`、`ldap_import_info`、`local_allowprocgrp_list`、`personal_vdisk`、`rapppolicy_iplist`、`rapppolicy_ipmap`、`rapppolicy_storages`、`root_ca`、`sec_allow_cab`、`sec_allow_proc`、`sec_allow_procgrp`、`sec_allowcab_list`、`sec_allowprocgrp_list`、`sec_desktop`、`sec_desktop_iplist`、`sec_desktop_ipsegment`、`sec_desktop_rclist`、`sec_group_policy`、`sec_group_policy_mapping`、`svpn_basic_policy`、`svpn_clouddisk_storage`、`svpn_dnsrule`、`svpn_ipsegandgroup`、`svpn_ipsegment`、`svpn_ntlm_policy`、`svpn_rewrite_obj`、`svpn_rewrite_param`、`svpnapp_groups_ctrl`、`svpnapp_policy_map`、`svpnappid`、`svpnapps_ctrl`、`svpnauthsvr`、`svpnauthsvr_addr`、`svpnauthsvr_domain_user`、`svpnauthsvr_ou`、`svpnauthsvr_sec_group`、`svpncfg`、`svpncustom`、`svpncustom_grp`、`svpncustom_user`、`svpndefaultusblist`、`svpnflashfilter`、`svpnflashredirect`、`svpngraphwhitelist`、`svpngroup`、`svpngrp_cert_dn`、`svpngrp_ou`、`svpngrp_radius`、`svpngrpolicy`、`svpngrpolicy_domain_user`、`svpngrpolicy_grp`、`svpngrpolicy_ou`、`svpngrpolicy_sec_group`、`svpngrpolicy_user`、`svpngrpolicy_vm`、`svpnipallrc`、`svpnlockfilelist`、`svpnrapp_rcmap`、`svpnrapp_server`、`svpnrapp_server_grp`、`svpnrapp_server_grp_info`、`svpnrapp_server_import_task`、`svpnrapp_server_power_plan`、`svpnrapp_storage`、`svpnrapps`、`svpnrapps_windows`、`svpnrc`、`svpnrc_addr`、`svpnrc_args`、`svpnrc_bwurl`、`svpnrc_easylink`、`svpnrc_fileshare_user`、`svpnrcgrp`、`svpnrole`、`svpnrole_authsec`、`svpnrole_grp`、`svpnrole_policy_grp`、`svpnrole_rc`、`svpnrole_rcgrp`、`svpnrole_sec`、`svpnrole_user`、`svpnsec_grp`、`svpnsso`、`svpntheme`、`svpntpl`、`svpnusbmaplist`、`svpnuser`、`svpnvdi_app_assign`、`svpnvdi_app_assign_tpl`、`svpnvdi_app_info`、`svpnvdi_app_stack`、`svpnvdi_app_stack_group`、`svpnvdi_app_stack_rc`、`svpnvdi_app_stack_rcgrp`、`svpnvdi_app_stack_task`、`svpnvdi_bat_opt_state`、`svpnvdi_poweroff_plan`、`svpnvdi_rc_ex`、`svpnvdi_task_using_object`、`svpnvdi_time_plan`、`svpnvdi_usbredir`、`svpnvdi_vm`、`svpnvdi_vm_ip`、`svpnvdi_vm_user`、`svpnvdi_vm_user_back`、`svpnvdi_workstation`、`svpnvdi_workstation_cfg`、`svpnvdi_workstation_rc`、`svpnvdi_workstation_using`、`svpnvideolist`、`svpnvm_postion`、`svpnvm_postion_network_convert`、`svpnvm_recover_task`、`svpnvtp_ctrl`、`tempauth_file_export_cfg`、`tempauth_usbmaplist`、`temporary_authority`、`temporary_domain_user`、`temporary_grp`、`temporary_ou`、`temporary_sec_group`、`themeused`、`totp_user`、`ubdpinfo`、`ubgeneral`、`ubhttp`、`upm_start_with_system_info`、`upm_store`、`user_profile_rule`、`user_ta_map`、`vdisk`、`vdisk_add_task`、`vdisk_delete_task`、`view_personal_vdisk`、`view_resource`、`vm_allocated_pos`、`vm_expansion_application`、`vm_reset_psw`、`vm_to_full_clone_task`、`vtp_global_settings`、`wsus_conf`、`wsusconf_rc_bind`、`wsusconf_rc_grp_bind`、`wsusconf_vm_bind`

## 10. db/sqlite3/sslvpnfixcfg.sq3

**完整路径**：`/sf/data/db/sqlite3/sslvpnfixcfg.sq3`

**表数量**：28

### 表 `autorule`
> 记录数 0 | 列(4)：`id` INTEGER | `domain` VARCHAR(255) | `note` VARCHAR(255) | `ruleopt` CHAR(1) DEFAULT '1'

### 表 `baserule_terminal`
> 记录数 0 | 列(2)：`baseruleid` INTEGER NOT NULL | `terminalid` INTEGER NOT NULL

### 表 `ctrl_rights`
> 记录数 0 | 列(4)：`ctrl_id` INTEGER NOT NULL | `rid` INTEGER NOT NULL | `rtype` INTEGER NOT NULL | `rflag` CHAR(1) DEFAULT '0'

### 表 `svpn_dnsrule`
> 记录数 0 | 列(3)：`id` integer | `rules_name` nvarchar(256) | `rules_description` nvarchar(32)

### 表 `svpn_ipsegandgroup`
> 记录数 0 | 列(3)：`no` integer | `ipno` integer | `ipgroupid` integer

### 表 `svpn_ipsegment`
> 记录数 1 | 列(4)：`ipno` integer | `ipbegin` integer(50) | `ipend` integer(50) | `ipname` varchar(50)

### 表 `svpnauthsvr`
> 记录数 0 | 列(31)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `authtype` INTEGER NOT NULL | `host` VARCHAR(48) | `port` INTEGER | `timeout` INTEGER | `enable` INTEGER | `r_secret` VARCHAR(48) | `r_method` INTEGER | `l_userdn` VARCHAR(510) | `l_userfilter` VARCHAR(126) | `l_userflag` VARCHAR(126) | `l_admin` VARCHAR(126) | `l_adminpass` VARCHAR(48) | `l_oneleve` INTEGER | `charset` VARCHAR(14) | `grpid` INTEGER | `r_makegroup` integer | `r_mobileid` INTEGER DEFAULT -1 | `r_mobilesubid` INTEGER DEFAULT -1 | `r_ipid` INTEGER DEFAULT -1 | `r_ipsubid` INTEGER DEFAULT -1 | `r_ipmaskid` INTEGER DEFAULT -1 | `r_ipmasksubid` INTEGER DEFAULT -1 | `l_mobilename` char(126) | `l_ipname` char(126) | `l_ipmaskname` char(126) | `l_bind_rc_param` INTEGER DEFAULT 0 | `l_bindrc_attr` char(512) | `l_rcgroup_id` INTEGER DEFAULT -1

### 表 `svpncfg`
> 记录数 27 | 列(4)：`fmodule` nvarchar(32) NOT NULL | `fsection` nvarchar(32) NOT NULL | `fcfgname` nvarchar(32) NOT NULL | `fcfgvalue` nvarchar(512)

### 表 `svpncustom`
> 记录数 1 | 列(4)：`page_title` VARCHAR(300) | `page_logo` VARCHAR(20) | `page_msg` VARCHAR(3072) | `page_color` VARCHAR(8)

### 表 `svpngroup`
> 记录数 3 | 列(30)：`id` INTEGER | `name` VARCHAR(156) NOT NULL | `note` VARCHAR(96) | `auth_type` INTEGER NOT NULL DEFAULT 0 | `auth_methods` INTEGER | `expire` INTEGER | `time_name` VARCHAR[32] | `max_users` INTEGER | `attributes` INTEGER | `is_special` INTEGER DEFAULT 0 | `ext_auth_id` INTEGER DEFAULT 0 | `auth_attr` varchar(50) | `defaultrcid` INTEGER DEFAULT NULL | `enablessltray` INTEGER DEFAULT 0 | `token_svr_id` INTEGER DEFAULT 0 | `bind_childou` VARCHAR(1) | `bind_ou` VARCHAR(1024) | `pgrpid` INTEGER DEFAULT 0 | `b_inherit_pattr` char(1) DEFAULT '1' | `b_inherit_prole` char(1) DEFAULT '1' | `b_force_inherit_auth` char(1) DEFAULT '0' | `b_force_bw_and_session` CHAR(1) DEFAULT '0' | `b_global_appsession` CHAR(1) DEFAULT '1' | `b_bandwidth_ctrl` CHAR(1) DEFAULT '0' | `send_bandwidth` INTEGER DEFAULT 0 | `recv_bandwidth` INTEGER DEFAULT 0 | `app_max_sessions` INTEGER DEFAULT 0 | `timeout` INTEGER DEFAULT 0 | `not_login_time` INTEGER DEFAULT 0 | `is_global_attr` INTEGER DEFAULT 0

### 表 `svpnipallrc`
> 记录数 2 | 列(22)：`id` INTEGER NOT NULL | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `type` INTEGER | `protocol` INTEGER | `service` VARCHAR(96) | `host_from` VARCHAR(254) | `host_to` VARCHAR(254) | `port_from` INTEGER | `port_to` INTEGER | `hide` INTEGER | `app_path` VARCHAR(360) | `use_sso` INTEGER DEFAULT 0 | `rc_grp_id` integer DEFAULT 0 | `rc_sort_id` integer DEFAULT 99999 | `rc_logo` varchar(20) | `load_balance` VARCHAR(1) DEFAULT 0 | `use_ub` INTEGER DEFAULT 0 | `is_app_recursion` VARCHAR(1) DEFAULT 0 | `is_enable_lockfile` VARCHAR(1) DEFAULT 0 | `lock_proc_name` VARCHAR(256) DEFAULT '' | `lock_proc_md5` VARCHAR(33) DEFAULT ''

### 表 `svpnlockfilelist`
> 记录数 0 | 列(3)：`rcid` INTEGER DEFAULT 0 | `lock_file_name` VARCHAR(256) DEFAULT '' | `lock_file_md5` VARCHAR(33) DEFAULT ''

### 表 `svpnrc`
> 记录数 2 | 列(22)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `type` INTEGER | `protocol` INTEGER | `service` VARCHAR(96) | `host_from` VARCHAR(254) | `host_to` VARCHAR(254) | `port_from` INTEGER | `port_to` INTEGER | `hide` INTEGER | `app_path` VARCHAR(720) | `use_sso` INTEGER DEFAULT 0 | `rc_grp_id` integer DEFAULT 0 | `rc_sort_id` integer DEFAULT 99999 | `rc_logo` varchar(20) | `load_balance` VARCHAR(1) DEFAULT 0 | `use_ub` INTEGER DEFAULT 0 | `is_app_recursion` VARCHAR(1) DEFAULT 0 | `is_enable_lockfile` VARCHAR(1) DEFAULT 0 | `lock_proc_name` VARCHAR(256) DEFAULT '' | `lock_proc_md5` VARCHAR(33) DEFAULT ''

### 表 `svpnrc_args`
> 记录数 0 | 列(3)：`rcid` integer NOT NULL | `arg_name` varchar(50) NOT NULL | `arg_value` varchar(300) NOT NULL

### 表 `svpnrcgrp`
> 记录数 2 | 列(8)：`id` INTEGER | `name` VARCHAR(96) | `note` VARCHAR(96) | `show_type` char(1) DEFAULT 0 | `is_show_note` char(1) DEFAULT 0 | `logo_width` INTEGER DEFAULT 0 | `logo_height` INTEGER DEFAULT 0 | `load_balance` VARCHAR(1) DEFAULT 0

### 表 `svpnrole`
> 记录数 0 | 列(4)：`id` INTEGER | `name` VARCHAR(156) NOT NULL | `note` VARCHAR(96) | `role_type` INTEGER DEFAULT 0

### 表 `svpnrole_authsec`
> 记录数 0 | 列(2)：`roleid` INTEGER NOT NULL | `secid` INTEGER NOT NULL

### 表 `svpnrole_grp`
> 记录数 0 | 列(2)：`roleid` INTEGER NOT NULL | `grpid` INTEGER NOT NULL

### 表 `svpnrole_rc`
> 记录数 0 | 列(2)：`roleid` INTEGER NOT NULL | `rcid` INTEGER NOT NULL

### 表 `svpnrole_rcgrp`
> 记录数 0 | 列(2)：`roleid` INTEGER | `rcgrpid` INTEGER

### 表 `svpnrole_sec`
> 记录数 0 | 列(2)：`roleid` INTEGER NOT NULL | `secid` INTEGER NOT NULL

### 表 `svpnrole_user`
> 记录数 0 | 列(2)：`roleid` INTEGER NOT NULL | `userid` INTEGER NOT NULL

### 表 `svpnsso`
> 记录数 0 | 列(4)：`userid` INTEGER | `rcid` INTEGER | `ssouser` VARCHAR(96) | `ssopwd` VARCHAR(96)

### 表 `svpntpl`
> 记录数 1 | 列(2)：`tpl_id` INTEGER | `cur_style` INTEGER NOT NULL DEFAULT 1

### 表 `svpnuser`
> 记录数 0 | 列(31)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `passwd` VARCHAR(96) | `phone` VARCHAR(20) | `cert_sn` VARCHAR(100) | `grpid` INTEGER NOT NULL DEFAULT -1 | `crypto_key` char(16) | `allocateip` integer DEFAULT 0 | `is_inherit_attr` char(1) DEFAULT 1 | `auth_methods` INTEGE DEFAULT 0 | `auth_type` INTEGER NOT NULL DEFAULT 0 | `ext_auth_id` INTERGER | `expire` INTEGER | `time_name` VARCHAR(32) | `attributes` INTEGER | `pwd_last_change` INTEGER DEFAULT 0 | `defaultrcid` INTEGER DEFAULT NULL | `enablessltray` INTEGER DEFAULT 0 | `token_svr_id` INTEGER DEFAULT 0 | `isfirst` char(1) DEFAULT 1 | `b_global_appsession` CHAR(1) DEFAULT '1' | `b_bandwidth_ctrl` CHAR(1) DEFAULT '0' | `send_bandwidth` INTEGER DEFAULT 0 | `recv_bandwidth` INTEGER DEFAULT 0 | `app_max_sessions` INTEGER DEFAULT 0 | `timeout` INTEGER DEFAULT 0 | `lastlogin_time` INTEGER DEFAULT 0 | `not_login_time` INTEGER DEFAULT 0 | `last_active_time` INTEGER DEFAULT 1262245219 | `is_global_attr` INTEGER DEFAULT 0

### 表 `ubdpinfo`
> 记录数 0 | 列(6)：`rcid` INTEGER DEFAULT 0 | `ubprotocol` varchar(1) DEFAULT -1 | `ubcharset` varchar(1) DEFAULT 0 | `ubdllpath` varchar(260) DEFAULT 'DefaultParser.dll' | `ubdllmd5` varchar(64) | `note` VARCHAR(1024)

### 表 `ubgeneral`
> 记录数 0 | 列(6)：`rcid` INTEGER DEFAULT 0 | `head` VARCHAR(512) | `offsetstr` VARCHAR(10) | `offset` INTEGER DEFAULT 0 | `namesize` INTEGER DEFAULT 0 | `endstr` VARCHAR(10)

### 表 `ubhttp`
> 记录数 0 | 列(4)：`rcid` INTEGER DEFAULT 0 | `host` INTEGER DEFAULT -1 | `path` VARCHAR(508) | `name` VARCHAR(96)

## 11. db/sqlite3/sslvpn.sq3

**完整路径**：`/sf/data/db/sqlite3/sslvpn.sq3`

**表数量**：215

### 表 `access_sec`
> 记录数 0 | 列(4)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `enable` INTEGER DEFAULT 1

### 表 `access_sec_grp`
> 记录数 0 | 列(2)：`access_sec_id` INTEGER NOT NULL | `grpid` INTEGER NOT NULL

### 表 `access_sec_rule`
> 记录数 0 | 列(2)：`access_sec_id` INTEGER NOT NULL | `ruleid` INTEGER

### 表 `access_sec_user`
> 记录数 0 | 列(2)：`access_sec_id` INTEGER NOT NULL | `userid` INTEGER NOT NULL

### 表 `apprules_group`
> 记录数 1849 | 列(7)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `pgroup` INTEGER NOT NULL | `desc` VARCHAR(256) DEFAULT '' | `is_default` INTEGER NOT NULL DEFAULT 1 | `is_leaf_node` INTEGER NOT NULL DEFAULT 0 | `rule_flag` INTEGER NOT NULL DEFAULT 0

### 表 `apprules_grp_policy`
> 记录数 0 | 列(4)：`id` INTEGER | `policy_id` INTEGER NOT NULL | `apprules_grp_id` INTEGER NOT NULL | `action` INTEGER NOT NULL

### 表 `apprules_policy`
> 记录数 0 | 列(5)：`id` INTEGER | `policy_id` INTEGER NOT NULL | `from_grp` INTEGER | `action` INTEGER NOT NULL | `apprules_guid` VARCHAR(32) NOT NULL

### 表 `apprules_record`
> 记录数 1002 | 列(18)：`id` INTEGER | `name` VARCHAR(256) DEFAULT '' | `GUID` VARCHAR(32) NOT NULL | `publisher_name` VARCHAR(128) DEFAULT '' | `product_name` VARCHAR(128) DEFAULT '' | `binary_name` VARCHAR(128) DEFAULT '' | `low_section` VARCHAR(64) DEFAULT '' | `high_section` VARCHAR(64) DEFAULT '*' | `path` VARCHAR(256) DEFAULT '' | `hash` VARCHAR(128) DEFAULT '' | `file_name` VARCHAR(128) DEFAULT '' | `file_size` INTEGER DEFAULT 0 | `groupid` INTEGER NOT NULL | `desc` VARCHAR(128) DEFAULT '' | `model` INTEGER NOT NULL | `rule_type` INTEGER NOT NULL | `is_default_rule` INTEGER DEFAULT 0 | `rule_flag` INTEGER DEFAULT 0

### 表 `aspace_feature_mgr_conf`
> 记录数 0 | 列(4)：`id` INTEGER NOT NULL | `feature_type` INTEGER NOT NULL | `enable` BOOLEAN NOT NULL | `bind_client_id` VARCHAR(64)

### 表 `auth_sec`
> 记录数 1 | 列(4)：`id` INTEGER | `name` VARCHAR(156) NOT NULL | `note` VARCHAR(96) | `enable` INTEGER DEFAULT 1

### 表 `auth_sec_role`
> 记录数 1 | 列(2)：`auth_sec_id` INTEGER NOT NULL | `roleid` INTEGER NOT NULL

### 表 `auth_sec_rule`
> 记录数 1 | 列(2)：`auth_sec_id` INTEGER NOT NULL | `ruleid` INTEGER NOT NULL

### 表 `baserule_terminal`
> 记录数 0 | 列(2)：`baseruleid` INTEGER NOT NULL | `terminalid` INTEGER NOT NULL

### 表 `browser_redirect_rules`
> 记录数 24 | 列(6)：`id` INTEGER | `name` VARCHAR(96) | `enable` INTEGER DEFAULT 0 | `grpolicy_id` INTEGER | `video_mini_duration` INTEGER NOT NULL DEFAULT 40 | `client_type` INTEGER NOT NULL DEFAULT 0

### 表 `browser_redirect_url`
> 记录数 70 | 列(3)：`id` INTEGER | `url` VARCHAR(256) | `rule_id` INTEGER

### 表 `condition_policy`
> 记录数 0 | 列(24)：`id` INTEGER | `enable` INTEGER DEFAULT 0 | `name` VARCHAR(96) NOT NULL | `desc` VARCHAR(256) | `object_type` INTEGER DEFAULT 0 | `condition_type` INTEGER | `ipgrp_id` INTEGER | `terminal_type` INTEGER | `action_type` INTEGER | `auth_methods` INTEGER | `disable_auxiliary_auth` INTEGER DEFAULT 0 | `area_id` INTEGER | `token_svr_id` INTEGER | `login_policy_id` INTEGER | `grp_policy_id` INTEGER | `remote_grp_policy_id` INTEGER DEFAULT 0 | `real_ip_grp_id` INTEGER DEFAULT 0 | `enable_local_policy` INTEGER DEFAULT 1 | `enable_atrust_policy` INTEGER DEFAULT 0 | `atrust_policy_id` VARCHAR(128) | `atrust_action_type` INTEGER DEFAULT 0 | `atrust_grp_policy_id` INTEGER DEFAULT 0 | `atrust_remote_grp_policy_id` INTEGER DEFAULT 0 | `priority` INTEGER NOT NULL DEFAULT 1

### 表 `condition_policy_acl`
> 记录数 0 | 列(4)：`id` INTEGER NOT NULL | `acl_id` INTEGER NOT NULL | `condition_policy_id` INTEGER NOT NULL | `owner` INTEGER

### 表 `condition_policy_dfw`
> 记录数 0 | 列(4)：`id` INTEGER | `condition_policy_id` INTEGER | `dfw_rule_id` text | `owner` INTEGER NOT NULL

### 表 `condition_policy_domain_user`
> 记录数 0 | 列(10)：`id` INTEGER | `objectGUID` VARCHAR(36) NOT NULL | `name` VARCHAR(96) NOT NULL | `account_name` VARCHAR(96) NOT NULL DEFAULT '' | `domain` VARCHAR(96) NOT NULL | `owner` INTEGER NOT NULL | `dn_name` VARCHAR(256) NOT NULL | `sec_group_name` VARCHAR(2048) NOT NULL | `condition_policy_id` INTEGER | `ldap_server_id` INTEGER

### 表 `condition_policy_grp`
> 记录数 0 | 列(3)：`id` INTEGER | `grp_id` INTEGER | `condition_policy_id` INTEGER

### 表 `condition_policy_ou`
> 记录数 0 | 列(7)：`id` INTEGER | `objectGUID` VARCHAR(36) NOT NULL | `name` VARCHAR(96) NOT NULL | `domain` VARCHAR(96) NOT NULL | `dn_name` VARCHAR(256) NOT NULL | `condition_policy_id` INTEGER | `ldap_server_id` INTEGER

### 表 `condition_policy_sec_group`
> 记录数 0 | 列(7)：`id` INTEGER | `objectGUID` VARCHAR(36) NOT NULL | `name` VARCHAR(96) NOT NULL | `domain` VARCHAR (96) NOT NULL | `parent_name` VARCHAR(2048) NOT NULL | `condition_policy_id` INTEGER | `ldap_server_id` INTEGER

### 表 `condition_policy_user`
> 记录数 0 | 列(3)：`id` INTEGER | `user_id` INTEGER | `condition_policy_id` INTEGER

### 表 `condition_policy_vm`
> 记录数 0 | 列(3)：`id` INTEGER | `vm_id` INTEGER | `condition_policy_id` INTEGER

### 表 `ctrl_admin_area`
> 记录数 1 | 列(4)：`id` INTEGER | `area_id` INTEGER NOT NULL | `admin_id` INTEGER | `admin_name` VARCHAR (64) NOT NULL

### 表 `ctrl_admin_ip_limit`
> 记录数 0 | 列(4)：`id` INTEGER | `admin_id` INTEGER NOT NULL | `ip_begin` INTEGER NOT NULL | `ip_end` INTEGER NOT NULL

### 表 `ctrl_admin_role`
> 记录数 1 | 列(3)：`id` INTEGER | `role_id` INTEGER NOT NULL | `admin_id` INTEGER

### 表 `ctrl_area`
> 记录数 3 | 列(7)：`id` INTEGER | `parea_id` INTEGER NOT NULL | `name` VARCHAR(256) NOT NULL | `note` VARCHAR(256) | `max_vm_num` INTEGER | `creater` VARCHAR(64) | `create_time` INTEGER

### 表 `ctrl_area_rc`
> 记录数 0 | 列(3)：`id` INTEGER | `area_id` INTEGER NOT NULL | `rc_id` INTEGER NOT NULL

### 表 `ctrl_authority`
> 记录数 130 | 列(5)：`id` INTEGER | `name` VARCHAR(256) NOT NULL | `authority_type` INTEGER | `pauthority_id` VARCHAR(64) | `authority_id` VARCHAR(64) NOT NULL

### 表 `ctrl_rights`
> 记录数 0 | 列(4)：`ctrl_id` INTEGER NOT NULL | `rid` INTEGER NOT NULL | `rtype` INTEGER NOT NULL | `rflag` CHAR(1) DEFAULT '0'

### 表 `ctrl_role`
> 记录数 9 | 列(5)：`id` INTEGER | `name` VARCHAR(256) NOT NULL | `note` VARCHAR(256) | `creater` VARCHAR(256) | `create_time` INTEGER

### 表 `ctrl_role_authority`
> 记录数 118 | 列(4)：`id` INTEGER | `role_id` INTEGER NOT NULL | `authority_id` VARCHAR (64) NOT NULL | `rw_access` INTEGER NOT NULL

### 表 `dir_redirect_info`
> 记录数 14 | 列(9)：`id` INTEGER | `display_name` VARCHAR(256) | `name` VARCHAR(256) | `type` INTEGER | `grpolicy_id` INTEGER | `status` INTEGER | `disk_type` INTEGER | `third_party_disk_path` VARCHAR(256) | `upm_disk_id` INTEGER

### 表 `educoursetable`
> 记录数 0 | 列(4)：`id` INTEGER | `name` VARCHAR(256) NOT NULL | `note` VARCHAR(256) DEFAULT '' | `ctype` INTEGER DEFAULT 0

### 表 `educoursetable_course`
> 记录数 0 | 列(8)：`id` INTEGER | `remark` VARCHAR(256) DEFAULT '' | `dayofweek` INTEGER NOT NULL DEFAULT 1 | `period` INTEGER NOT NULL DEFAULT 1 | `weeks` VARCHAR(256) NOT NULL DEFAULT '' | `weekstr` VARCHAR(256) NOT NULL DEFAULT '' | `coursetable_id` INTEGER NOT NULL | `coursetemplate_id` INTEGER NOT NULL

### 表 `educoursetable_free`
> 记录数 0 | 列(3)：`coursetable_id` INTEGER NOT NULL | `enable_trc` INTEGER DEFAULT 0 | `teacher_rcid` INTEGER

### 表 `educoursetable_interim`
> 记录数 0 | 列(6)：`id` INTEGER | `course_date` INTEGER NOT NULL DEFAULT 0 | `period` INTEGER NOT NULL DEFAULT -1 | `template_id` INTEGER | `coursetable_id` INTEGER NOT NULL | `user_name` VARCHAR(96) DEFAULT ''

### 表 `educoursetable_plan`
> 记录数 0 | 列(4)：`coursetable_id` INTEGER NOT NULL | `is_associate` INTEGER DEFAULT 0 | `enable_trc` INTEGER DEFAULT 0 | `teacher_rcid` INTEGER

### 表 `educoursetable_rc`
> 记录数 0 | 列(2)：`coursetable_id` INTEGER NOT NULL | `rcid` INTEGER NOT NULL

### 表 `educoursetable_rcgrp`
> 记录数 0 | 列(2)：`coursetable_id` INTEGER NOT NULL | `rcgrpid` INTEGER NOT NULL

### 表 `educoursetable_template`
> 记录数 0 | 列(5)：`id` INTEGER | `course_name` VARCHAR(256) NOT NULL DEFAULT '' | `student_rcid` INTEGER NOT NULL | `teacher_rcid` INTEGER DEFAULT -1 | `remark` VARCHAR(256) DEFAULT ''

### 表 `educoursetable_time`
> 记录数 0 | 列(3)：`id` INTEGER | `start_time` INTEGER DEFAULT 0 | `end_time` INTEGER DEFAULT 0

### 表 `external_app_policy_map`
> 记录数 0 | 列(5)：`id` INTEGER | `app_id` INTEGER NOT NULL | `policy_id` INTEGER NOT NULL | `type` INTEGER | `enable` INTEGER

### 表 `external_apprules_grp_policy`
> 记录数 0 | 列(4)：`id` INTEGER | `policy_id` INTEGER NOT NULL | `apprules_grp_id` INTEGER NOT NULL | `action` INTEGER NOT NULL

### 表 `external_apprules_policy`
> 记录数 0 | 列(5)：`id` INTEGER | `policy_id` INTEGER NOT NULL | `from_grp` INTEGER | `action` INTEGER NOT NULL | `apprules_guid` VARCHAR(32) NOT NULL

### 表 `external_browser_redirect_rules`
> 记录数 0 | 列(6)：`id` INTEGER | `name` VARCHAR(96) | `enable` INTEGER DEFAULT 0 | `grpolicy_id` INTEGER | `video_mini_duration` INTEGER NOT NULL DEFAULT 40 | `client_type` INTEGER NOT NULL DEFAULT 0

### 表 `external_browser_redirect_url`
> 记录数 0 | 列(3)：`id` INTEGER | `url` VARCHAR(256) | `rule_id` INTEGER

### 表 `external_dir_redirect_info`
> 记录数 0 | 列(9)：`id` INTEGER | `display_name` VARCHAR(256) | `name` VARCHAR(256) | `type` INTEGER | `grpolicy_id` INTEGER | `status` INTEGER | `disk_type` INTEGER | `third_party_disk_path` VARCHAR(256) | `upm_disk_id` INTEGER

### 表 `external_file_export_cfg`
> 记录数 0 | 列(8)：`id` INTEGER | `grpolicy_id` INTEGER | `settings` INTEGER DEFAULT 0 | `single_file_size_max` INTEGER DEFAULT 10 | `single_export_count_max` INTEGER DEFAULT 5 | `a_hour_file_count_max` INTEGER DEFAULT 25 | `work_time` VARCHAR(128) | `audit_notice_str` VARCHAR(256)

### 表 `external_flashfilter`
> 记录数 0 | 列(3)：`id` INTEGER | `grpolicy_id` INTEGER | `filter_url` VARCHAR(1024)

### 表 `external_flashredirect`
> 记录数 0 | 列(3)：`id` INTEGER | `grpolicy_id` INTEGER | `redirect_url` VARCHAR(1024)

### 表 `external_grpolicy`
> 记录数 0 | 列(160)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `priority` INTEGER NOT NULL DEFAULT 0 | `enable` INTEGER NOT NULL DEFAULT 1 | `send_bandwidth_limit` INTEGER DEFAULT 0 | `recv_bandwidth_limit` INTEGER DEFAULT 0 | `tcpapplication_sessions_limit` INTEGER DEFAULT 0 | `surfing_history_erase_setting` INTEGER DEFAULT 0 | `service_setting` INTEGER DEFAULT 0 | `hardid_count_limit` INTEGER DEFAULT 0 | `default_rc_id` INTEGER DEFAULT NULL | `online_timeout` INTEGER DEFAULT 0 | `nologin_lockout_time` INTEGER DEFAULT 0 | `timeplan_name` VARCHAR(96) | `private_user_right_setting` INTEGER DEFAULT 0 | `sec_desktop_id` INTEGER | `remote_domain` VARCHAR(256) DEFAULT '' | `account_type` CHAR(1) DEFAULT '0' | `account_settings` INTEGER DEFAULT 1 | `device_settings` INTEGER DEFAULT 7 | `wingp_settings` INTEGER DEFAULT 1535 | `spice_settings` INTEGER DEFAULT 435 | `cache_level` INTEGER DEFAULT 2 | `jpeg_compression_rate` INTEGER DEFAULT 90 | `frame_rate` INTEGER DEFAULT 15 | `diskmapflowcontrol` INTEGER DEFAULT 0 | `clipflowcontrol` INTEGER DEFAULT 0 | `enable_apprules` INTEGER DEFAULT 2 | `ntfs_enable` INTEGER DEFAULT 0 | `rev_cpy_size` INTEGER DEFAULT 0 | `no_input_timeout` INTEGER DEFAULT 0 | `water_settings` INTEGER DEFAULT 0 | `waterMarkTypeface` INTEGER DEFAULT 30 | `waterMarkBoard` INTEGER DEFAULT 2 | `waterMarkTran` INTEGER DEFAULT 30 | `waterMarkBoardTran` INTEGER DEFAULT 30 | `waterMarkSlope` INTEGER DEFAULT 0 | `waterMarkContent` VARCHAR(46) DEFAULT '' | `waterMarkColor` VARCHAR(8) DEFAULT '0000FF' | `waterMarkBoardColor` VARCHAR(8) DEFAULT '0000FF' | `sec_style` INTEGER DEFAULT 4 | `spicec_setting_ex` INTEGER DEFAULT 0 | `clipflowup` INTEGER DEFAULT 300 | `clipflowdown` INTEGER DEFAULT 300 | `diskmapflowup` INTEGER DEFAULT 300 | `diskmapflowdown` INTEGER DEFAULT 300 | `usbmapflowup` INTEGER DEFAULT 300 | `usbmapflowdown` INTEGER DEFAULT 300 | `transport_protocol_2d` INTEGER DEFAULT 0 | `hedc_compress_rate` INTEGER DEFAULT 80 | `hedc_frame_rate` INTEGER DEFAULT 30 | `record_quality` INTEGER DEFAULT 2 | `playback_quality` INTEGER DEFAULT 2 | `remote_image_quality` INTEGER DEFAULT 80 | `dynamic_image_filter` INTEGER DEFAULT 0 | `cloud_disk_enable` INTEGER DEFAULT 0 | `clouddisk_priv_dir_id` INTEGER DEFAULT -1 | `com_num` VARCHAR(96) DEFAULT 'com2' | `clouddisk_pub_dir_id` INTEGER DEFAULT -1 | `frame_rate_3d` INTEGER DEFAULT 30 | `average_bitrate_3d` INTEGER DEFAULT 20 | `profile_level_3d` INTEGER DEFAULT 2 | `image_encode_format_3d` INTEGER DEFAULT 1 | `area_id` INTEGER NOT NULL DEFAULT 0 | `vm_mem_limit` INTEGER NOT NULL DEFAULT 8 | `vm_cpu_limit` INTEGER NOT NULL DEFAULT 4 | `vm_disk_limit` INTEGER NOT NULL DEFAULT 500 | `vm_disk_add_limit` INTEGER NOT NULL DEFAULT 200 | `self_service_setting` INTEGER NOT NULL DEFAULT 0 | `limit_login_ipgrp_id` INTEGER NOT NULL DEFAULT -1 | `vdi_spice_net_type` INTEGER DEFAULT 0 | `vdi_fqp_type` INTEGER DEFAULT 0 | `vdi_balance_best_video_quality` INTEGER DEFAULT 70 | `vdi_balance_best_video_fps` INTEGER DEFAULT 23 | `vdi_balance_worst_video_quality` INTEGER DEFAULT 52 | `vdi_balance_worst_video_fps` INTEGER DEFAULT 4 | `vdi_qpf_best_video_quality` INTEGER DEFAULT 70 | `vdi_qpf_best_video_fps` INTEGER DEFAULT 23 | `vdi_qpf_worst_video_quality` INTEGER DEFAULT 58 | `vdi_qpf_worst_video_fps` INTEGER DEFAULT 4 | `vdi_fpsf_best_video_quality` INTEGER DEFAULT 70 | `vdi_fpsf_best_video_fps` INTEGER DEFAULT 23 | `vdi_fpsf_worst_video_quality` INTEGER DEFAULT 36 | `vdi_fpsf_worst_video_fps` INTEGER DEFAULT 8 | `vdi_frame_smooth_max_delay` INTEGER DEFAULT 500 | `vdi_frame_smooth_reset_max_delay` INTEGER DEFAULT 500 | `vdi_frame_smooth_update_elapse` INTEGER DEFAULT 10000 | `vdi_spice_enc_method` INTEGER DEFAULT 3 | `vdi_spice_enc_policy` INTEGER DEFAULT 1023 | `vdi_refresh_delay` INTEGER DEFAULT 500 | `vdi_small_jpeg_pixels` INTEGER DEFAULT 40000 | `vdi_refresh_frame_jpeg444_quality` INTEGER DEFAULT 90 | `vdi_plz_encode_jpeg444_quality` INTEGER DEFAULT 80 | `lock_screen_less_cpu_time` INTEGER NOT NULL DEFAULT 10 | `vm_screensavers_time` INTEGER NOT NULL DEFAULT 5 | `screensavers_option` INTEGER NOT NULL DEFAULT 1 | `spice_settings_exp` INTEGER NOT NULL DEFAULT 2 | `user_profile_sync_data_size` INTEGER DEFAULT 30 | `camera_mode` INTEGER DEFAULT 2 | `camera_fps` INTEGER DEFAULT 20 | `camera_clarity` INTEGER DEFAULT 10 | `enable_app_opt` INTEGER DEFAULT 0 | `auto_login` INTEGER DEFAULT 0 | `retain_time` INTEGER DEFAULT 0 | `tci_usb_enable` INTEGER DEFAULT 0 | `fslogix_policy` TEXT DEFAULT '' | `tci_settings` INTEGER DEFAULT 0 | `vdi_enable_fqpc` INTEGER DEFAULT 0 | `pc_image_encode_format_3d` INTERGER DEFAULT 1 | `pc_frame_rate_3d` INTERGER DEFAULT 40 | `pc_average_bitrate_3d` INTERGER DEFAULT 40 | `pc_settings` INTERGER DEFAULT 0 | `pc_water_settings` INTERGER DEFAULT 2 | `pcWaterMarkContent` VARCHAR(46) DEFAULT '涉密信息 严禁泄露' | `pcWaterMarkColor` VARCHAR(8) DEFAULT 'A8A8A8' | `pcWaterMarkBoardColor` VARCHAR(8) DEFAULT 'A8A8A8' | `pcWaterMarkTypeface` INTERGER DEFAULT 24 | `pcWaterMarkBoard` INTERGER DEFAULT 0 | `pcWaterMarkTran` INTERGER DEFAULT 82 | `pcWaterMarkBoardTran` INTERGER DEFAULT 100 | `pcWaterMarkSlope` INTERGER DEFAULT 45 | `pcSecStyle` INTERGER DEFAULT 4 | `pc_rev_cpy_size` INTERGER DEFAULT 0 | `pcWaterMarkLayout` INTERGER DEFAULT 2 | `pcWaterMarkFonttype` INTERGER DEFAULT 0 | `vdi_frame_smooth_min_delay` INTEGER DEFAULT 30 | `waterMarkFonttype` INTEGER DEFAULT 0 | `waterMarkLayout` INTEGER DEFAULT 0 | `enableAllModules` INTEGER DEFAULT 0 | `privateDesktopModuleSetting` INTEGER DEFAULT 0 | `shareDesktopModuleSetting` INTEGER DEFAULT 0 | `pcModuleSetting` INTEGER DEFAULT 0 | `tciModuleSetting` INTEGER DEFAULT 0 | `batch_id` VARCHAR(64) DEFAULT '' | `external_id` INTEGER | `rem_water_settings` INTEGER DEFAULT 2 | `remWaterMarkContent` VARCHAR(46) DEFAULT '涉密信息 严禁泄露' | `remWaterMarkColor` VARCHAR(8) DEFAULT 'A8A8A8' | `remWaterMarkBoardColor` VARCHAR(8) DEFAULT 'A8A8A8' | `remWaterMarkTypeface` INTERGER DEFAULT 24 | `remWaterMarkBoard` INTERGER DEFAULT 0 | `remWaterMarkTran` INTERGER DEFAULT 82 | `remWaterMarkBoardTran` INTERGER DEFAULT 100 | `remWaterMarkSlope` INTERGER DEFAULT 45 | `remSecStyle` INTERGER DEFAULT 4 | `remWaterMarkLayout` INTERGER DEFAULT 1 | `remWaterMarkFonttype` INTERGER DEFAULT 0 | `max_qp_3d` INTEGER NOT NULL DEFAULT 35 | `virtual_print_software` INTEGER NOT NULL DEFAULT 0 | `smart_encoder_card_type` INTEGER DEFAULT 2 | `smart_encoder_video_coding_type` INTEGER DEFAULT 1 | `smart_encoder_avg_bitrate` INTEGER DEFAULT 2560 | `sbc_nest_enable` INTEGER NOT NULL DEFAULT 0 | `no_keepalive_timeout` INTERGER DEFAULT 7200 | `upm_settings` INTERGER DEFAULT 84 | `pc_cloud_disk_enable` INTEGER DEFAULT 0 | `pc_cloud_disk_pub_dir_id` INTEGER DEFAULT -1 | `pc_cloud_disk_priv_dir_id` INTEGER DEFAULT -1 | `pc_cloud_hide_local_disk` INTEGER DEFAULT 1

### 表 `external_grpolicy_domain_user`
> 记录数 0 | 列(10)：`id` INTEGER | `objectGUID` VARCHAR (36) NOT NULL | `name` VARCHAR (96) NOT NULL | `account_name` VARCHAR (96) NOT NULL DEFAULT '' | `dn_name` VARCHAR (256) NOT NULL | `sec_group_name` VARCHAR (2048) NOT NULL | `domain` VARCHAR (96) NOT NULL | `owner` INTEGER NOT NULL | `external_grpolicy_id` INTEGER | `ldap_server_id` INTEGER

### 表 `external_grpolicy_grp`
> 记录数 0 | 列(3)：`id` INTEGER | `external_grpolicy_id` INTEGER NOT NULL DEFAULT 0 | `grp_id` INTEGER NOT NULL DEFAULT 0

### 表 `external_grpolicy_ou`
> 记录数 0 | 列(7)：`id` INTEGER | `objectGUID` VARCHAR (36) NOT NULL | `name` VARCHAR (96) NOT NULL | `dn_name` VARCHAR (256) NOT NULL | `domain` VARCHAR (96) NOT NULL | `external_grpolicy_id` INTEGER | `ldap_server_id` INTEGER

### 表 `external_grpolicy_sec_group`
> 记录数 0 | 列(7)：`id` INTEGER | `objectGUID` VARCHAR (36) NOT NULL | `name` VARCHAR (96) NOT NULL | `domain` VARCHAR (96) NOT NULL | `parent_name` VARCHAR (2048) NOT NULL | `external_grpolicy_id` INTEGER | `ldap_server_id` INTEGER

### 表 `external_grpolicy_user`
> 记录数 0 | 列(3)：`id` INTEGER | `external_grpolicy_id` INTEGER NOT NULL DEFAULT 0 | `user_id` INTEGER NOT NULL DEFAULT 0

### 表 `external_grpolicy_vm`
> 记录数 0 | 列(3)：`id` INTEGER | `external_grpolicy_id` INTEGER NOT NULL DEFAULT 0 | `vm_id` INTEGER NOT NULL DEFAULT 0

### 表 `external_rapppolicy_iplist`
> 记录数 0 | 列(5)：`id` INTEGER | `type` CHAR(1) | `ip_from` VARCHAR(16) | `ip_to` VARCHAR(16) | `hostname` VARCHAR(255)

### 表 `external_rapppolicy_ipmap`
> 记录数 0 | 列(2)：`rapp_policy_id` INTEGER | `rapp_iplist_id` INTEGER

### 表 `external_rapppolicy_storages`
> 记录数 0 | 列(3)：`rapp_policy_id` INTEGER | `rapp_storage_id` INTEGER | `access` INTEGER DEFAULT 0

### 表 `external_upm_start_with_system_info`
> 记录数 0 | 列(8)：`id` INTEGER | `name` VARCHAR(256) DEFAULT '' | `path` VARCHAR(512) DEFAULT '' | `type` INTEGER DEFAULT 0 | `desc` VARCHAR(256) DEFAULT '' | `grpolicy_id` INTEGER | `status` INTEGER DEFAULT 1 | `path_type` INTEGER DEFAULT 0

### 表 `external_upm_store`
> 记录数 0 | 列(6)：`id` INTEGER | `grpolicy_id` INTEGER | `store_type` INTEGER | `disk_type` INTEGER | `third_party_disk_path` VARCHAR(256) | `upm_disk_id` INTEGER

### 表 `external_usbmaplist`
> 记录数 0 | 列(18)：`id` INTEGER | `grpolicy_id` INTEGER | `usb_id` VARCHAR(255) | `desc` VARCHAR(255) | `type` INTEGER DEFAULT 0 | `camera_default_config` INTEGER DEFAULT 0 | `quirk` integer DEFAULT 0 | `platform` integer DEFAULT 0 | `param` VARCHAR(128) DEFAULT '' | `resratio` VARCHAR(64) DEFAULT '' | `state` INTEGER DEFAULT 1 | `resetpart` VARCHAR(64) DEFAULT '' | `otherset` integer DEFAULT 0 | `device_ver` VARCHAR(32) DEFAULT '' | `level` INTEGER DEFAULT 1 | `usb_owner` INTEGER DEFAULT 0 | `rwmode` INTEGER DEFAULT 2 | `devtype` INTEGER DEFAULT 1

### 表 `external_user_profile_rule`
> 记录数 0 | 列(11)：`id` INTEGER | `name` VARCHAR(256) DEFAULT '' | `path` VARCHAR(512) DEFAULT '' | `type` INTEGER DEFAULT 0 | `desc` VARCHAR(256) DEFAULT '' | `grpolicy_id` INTEGER DEFAULT 0 | `status` INTEGER DEFAULT 1 | `path_type` INTEGER DEFAULT 0 | `enable_white_list` INTEGER DEFAULT 0 | `white_list_file` VARCHAR(512) DEFAULT '' | `white_list_dir` VARCHAR(512) DEFAULT ''

### 表 `external_videolist`
> 记录数 0 | 列(7)：`id` INTEGER | `grpolicy_id` INTEGER | `name` VARCHAR(96) NOT NULL | `process_type` INTEGER NOT NULL | `process_value` INTEGER | `enable_state` INTEGER DEFAULT 1 | `is_default` INTEGER DEFAULT 0

### 表 `extuser`
> 记录数 0 | 列(5)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `creat_time` VARCHAR(20) | `key` VARCHAR(96) | `srv_id` INTEGER

### 表 `file_export_cfg`
> 记录数 0 | 列(8)：`id` INTEGER | `grpolicy_id` INTEGER | `settings` INTEGER DEFAULT 0 | `single_file_size_max` INTEGER DEFAULT 10 | `single_export_count_max` INTEGER DEFAULT 5 | `a_hour_file_count_max` INTEGER DEFAULT 25 | `work_time` VARCHAR(128) | `audit_notice_str` VARCHAR(256)

### 表 `ip_group`
> 记录数 1 | 列(3)：`id` INTEGER | `name` VARCHAR(96) | `note` VARCHAR(96) DEFAULT ''

### 表 `ip_segment`
> 记录数 1 | 列(4)：`id` INTEGER | `ip_begin` INTEGER NOT NULL | `ip_end` INTEGER NOT NULL | `group_id` INTEGER NOT NULL

### 表 `ldap_import_dn`
> 记录数 0 | 列(2)：`dn` VARCHAR(256) NOT NULL | `infoid` INTEGER NOT NULL

### 表 `ldap_import_info`
> 记录数 0 | 列(9)：`id` INTEGER | `ldapid` INTEGER NOT NULL | `grpid` INTEGER NOT NULL | `attr` INTEGER | `enable_autoimport` INTEGER | `autoimport_type` INTEGER | `interval` INTEGER | `day` INTEGER | `hour` INTEGER

### 表 `local_allowprocgrp_list`
> 记录数 0 | 列(2)：`sec_desktop_id` INTEGER | `procgrp_id` INTEGER NOT NULL

### 表 `personal_vdisk`
> 记录数 0 | 列(9)：`id` INTEGER | `vdisk_id` INTEGER NOT NULL | `rcid` INTEGER NOT NULL | `apply_user_name` varchar(96) | `auth_server_id` INTEGER DEFAULT -1 | `bind_type` INTEGER DEFAULT 0 | `view_status` INTEGER DEFAULT 1 | `create_time` INTEGER DEFAULT -1 | `update_time` INTEGER DEFAULT -1

### 表 `rapppolicy_iplist`
> 记录数 0 | 列(5)：`id` INTEGER | `type` CHAR(1) | `ip_from` VARCHAR(16) | `ip_to` VARCHAR(16) | `hostname` VARCHAR(255)

### 表 `rapppolicy_ipmap`
> 记录数 0 | 列(2)：`rapp_policy_id` INTEGER | `rapp_iplist_id` INTEGER

### 表 `rapppolicy_storages`
> 记录数 0 | 列(3)：`rapp_policy_id` INTEGER | `rapp_storage_id` INTEGER | `access` INTEGER DEFAULT 0

### 表 `root_ca`
> 记录数 0 | 列(13)：`id` INTEGER | `name` VARCHAR(16) NOT NULL | `note` VARCHAR(96) | `enable` INTEGER DEFAULT 1 | `attributes` INTEGER DEFAULT 0 | `nameattr` INTEGER DEFAULT 0 | `nameoid` VARCHAR(96) | `snattr` INTEGER DEFAULT 0 | `snoid` VARCHAR(96) | `charset` VARCHAR(28) | `subject` VARCHAR(256) | `keyid` VARCHAR(40) | `defgrpid` INTEGER DEFAULT -1

### 表 `sec_allow_cab`
> 记录数 0 | 列(3)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `sign` VARCHAR(256)

### 表 `sec_allow_proc`
> 记录数 0 | 列(5)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `content` VARCHAR(256) | `type` INTEGER DEFAULT 1 | `procgrp_id` INTEGER

### 表 `sec_allow_procgrp`
> 记录数 0 | 列(3)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `description` VARCHAR(96)

### 表 `sec_allowcab_list`
> 记录数 0 | 列(2)：`sec_desktop_id` INTEGER | `cab_id` INTEGER NOT NULL

### 表 `sec_allowprocgrp_list`
> 记录数 0 | 列(2)：`sec_desktop_id` INTEGER | `procgrp_id` INTEGER NOT NULL

### 表 `sec_desktop`
> 记录数 4 | 列(9)：`id` INTEGER | `basic_access_perm` INTEGER DEFAULT 0 | `show_service` INTEGER DEFAULT 0 | `redirect_files` INTEGER DEFAULT 6 | `exit_sec_desktop_setting` INTEGER DEFAULT 0 | `export_file_setting` INTEGER DEFAULT 0 | `audit_file_size` INTEGER DEFAULT 512 | `visited_time_offline` INTEGER DEFAULT 60 | `enable_sec_proclist` INTEGER DEFAULT 0

### 表 `sec_desktop_iplist`
> 记录数 0 | 列(3)：`id` INTEGER | `ip_begin` INTEGER NOT NULL | `ip_end` INTEGER NOT NULL

### 表 `sec_desktop_ipsegment`
> 记录数 0 | 列(2)：`sec_desktop_id` INTEGER | `iplist_id` INTEGER

### 表 `sec_desktop_rclist`
> 记录数 0 | 列(2)：`sec_desktop_id` INTEGER | `rcid` INTEGER NOT NULL

### 表 `sec_group_policy`
> 记录数 0 | 列(7)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(48) DEFAULT '' | `authsvr_id` INTEGER NOT NULL | `grp_policy_id` INTEGER DEFAULT -1 | `priority` INTEGER DEFAULT -1 | `enable` INTEGER DEFAULT 1

### 表 `sec_group_policy_mapping`
> 记录数 0 | 列(3)：`id` INTEGER | `sec_group_policy_id` INTEGER | `sec_group_name` VARCHAR(156) NOT NULL

### 表 `svpn_basic_policy`
> 记录数 0 | 列(5)：`id` INTEGER | `name` VARCHAR(100) NOT NULL | `auth_type` VARCHAR(1) NOT NULL DEFAULT 0 | `username` VARCHAR(256) | `password` VARCHAR(256)

### 表 `svpn_clouddisk_storage`
> 记录数 0 | 列(8)：`id` INTEGER | `name` VARCHAR(255) | `path` VARCHAR(768) | `sid` INTEGER | `type` CHAR(1) DEFAULT '0' | `cloud_disk_username` VARCHAR(100) DEFAULT '' | `cloud_disk_password` VARCHAR(156) DEFAULT '' | `cloud_disk_note` VARCHAR(128) DEFAULT ''

### 表 `svpn_dnsrule`
> 记录数 0 | 列(3)：`id` integer | `rules_name` nvarchar(256) | `rules_description` nvarchar(32)

### 表 `svpn_ipsegandgroup`
> 记录数 0 | 列(3)：`no` integer | `ipno` integer | `ipgroupid` integer

### 表 `svpn_ipsegment`
> 记录数 1 | 列(5)：`ipno` integer | `ipbegin` integer(50) | `ipend` integer(50) | `ipname` varchar(50) | `BindingNodeName` char(32) DEFAULT ''

### 表 `svpn_ntlm_policy`
> 记录数 0 | 列(7)：`id` INTEGER | `name` VARCHAR(100) NOT NULL | `domain` VARCHAR(256) | `auth_type` VARCHAR(1) NOT NULL DEFAULT 0 | `username` VARCHAR(256) | `password` VARCHAR(256) | `both_ntlm_v1` VARCHAR(1) DEFAULT 0

### 表 `svpn_rewrite_obj`
> 记录数 0 | 列(5)：`id` INTEGER | `classid` VARCHAR(256) NOT NULL | `note` VARCHAR(100) | `Type` VARCHAR(1) DEFAULT '0' | `rcid` INTEGER DEFAULT NULL

### 表 `svpn_rewrite_param`
> 记录数 0 | 列(4)：`objId` INTEGER NOT NULL | `type` VARCHAR(1) DEFAULT '0' | `name` VARCHAR(256) NOT NULL | `UrlParIndex` VARCHAR(100)

### 表 `svpnapp_groups_ctrl`
> 记录数 8 | 列(6)：`id` INTEGER | `name` VARCHAR(56) NOT NULL | `note` VARCHAR(48) | `group_id` INTEGER NOT NULL DEFAULT 0 | `type` INTEGER | `version` INTEGER

### 表 `svpnapp_policy_map`
> 记录数 0 | 列(5)：`id` INTEGER | `app_id` INTEGER NOT NULL | `policy_id` INTEGER NOT NULL | `type` INTEGER | `enable` INTEGER

### 表 `svpnappid`
> 记录数 0 | 列(4)：`id` INTEGER | `name` VARCHAR(256) NOT NULL | `appid` VARCHAR(256) NOT NULL | `appsecret` VARCHAR(256) NOT NULL

### 表 `svpnapps_ctrl`
> 记录数 52 | 列(7)：`id` INTEGER | `name` VARCHAR(56) NOT NULL | `display_name` VARCHAR(56) NOT NULL | `note` VARCHAR(48) | `group_id` INTEGER NOT NULL | `type` INTEGER | `version` INTEGER

### 表 `svpnauthsvr`
> 记录数 0 | 列(47)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `authtype` INTEGER NOT NULL | `timeout` INTEGER | `enable` INTEGER | `r_secret` VARCHAR(152) | `r_method` INTEGER | `l_userdn` VARCHAR(510) | `l_userfilter` VARCHAR(126) | `l_userflag` VARCHAR(126) | `l_admin` VARCHAR(126) | `l_adminpass` VARCHAR(152) | `l_oneleve` INTEGER | `charset` VARCHAR(14) | `grpid` INTEGER | `r_makegroup` integer | `r_mobileid` INTEGER DEFAULT -1 | `r_mobilesubid` INTEGER DEFAULT -1 | `r_ipid` INTEGER DEFAULT -1 | `r_ipsubid` INTEGER DEFAULT -1 | `r_ipmaskid` INTEGER DEFAULT -1 | `r_ipmasksubid` INTEGER DEFAULT -1 | `l_autoimport` VARCHAR(1) DEFAULT '0' | `l_mobilename` char(126) | `l_ipname` char(126) | `l_ipmaskname` char(126) | `l_bind_rc_param` INTEGER DEFAULT 0 | `l_bindrc_attr` char(512) | `l_rcgroup_id` INTEGER DEFAULT -1 | `is_enable_role_map` VARCHAR(1) DEFAULT 0 | `auth_order` INTEGER DEFAULT 0 | `is_allow_empty_pwd` INTEGER DEFAULT 1 | `is_importeduser_auth` INTEGER DEFAULT 0 | `is_enable_chgpwd` INTEGER DEFAULT 1 | `password_type` INTEGER DEFAULT 1 | `l_add_pwdcache` INTEGER DEFAULT 0 | `l_extparm` VARCHAR(126) DEFAULT '' | `l_expire_atr` VARCHAR(126) DEFAULT '' | `chgpwd_tips` VARCHAR(256) DEFAULT '' | `l_domain_suffix` VARCHAR(126) DEFAULT '' | `l_add_domain` INTEGER DEFAULT 0 | `ldap_type` INTEGER DEFAULT 0 | `auth_domain` VARCHAR(1024) DEFAULT '' | `l_othermobilename` char(126) DEFAULT '' | `auth_scope_limitation_enable` INTEGER DEFAULT 0 | `show_domain_enable` INTEGER DEFAULT 0

### 表 `svpnauthsvr_addr`
> 记录数 0 | 列(4)：`auth_host` VARCHAR(256) NOT NULL | `auth_port` INTEGER | `auth_ord` INTEGER NOT NULL DEFAULT 0 | `svrid` INTEGER NOT NULL

### 表 `svpnauthsvr_domain_user`
> 记录数 0 | 列(9)：`id` INTEGER | `objectGUID` VARCHAR(36) NOT NULL | `name` VARCHAR(96) NOT NULL | `account_name` VARCHAR(96) NOT NULL DEFAULT '' | `domain` VARCHAR(96) NOT NULL | `owner` INTEGER NOT NULL | `dn_name` VARCHAR(256) NOT NULL | `sec_group_name` VARCHAR(2048) NOT NULL | `server_id` INTEGER

### 表 `svpnauthsvr_ou`
> 记录数 0 | 列(6)：`id` INTEGER | `objectGUID` VARCHAR(36) NOT NULL | `name` VARCHAR(96) NOT NULL | `domain` VARCHAR(96) NOT NULL | `dn_name` VARCHAR(256) NOT NULL | `server_id` INTEGER

### 表 `svpnauthsvr_sec_group`
> 记录数 0 | 列(6)：`id` INTEGER | `objectGUID` VARCHAR(36) NOT NULL | `name` VARCHAR(96) NOT NULL | `domain` VARCHAR (96) NOT NULL | `parent_name` VARCHAR(2048) NOT NULL | `server_id` INTEGER

### 表 `svpncfg`
> 记录数 30 | 列(4)：`fmodule` nvarchar(32) NOT NULL | `fsection` nvarchar(32) NOT NULL | `fcfgname` nvarchar(32) NOT NULL | `fcfgvalue` nvarchar(512)

### 表 `svpncustom`
> 记录数 1 | 列(5)：`id` INTEGER | `addr` VARCHAR(256) | `note` VARCHAR(48) | `tpl_id` INTEGER NOT NULL | `login_mode` INTEGER NOT NULL DEFAULT 0

### 表 `svpncustom_grp`
> 记录数 1 | 列(2)：`customid` INTEGER NOT NULL | `grpid` INTEGER NOT NULL

### 表 `svpncustom_user`
> 记录数 1 | 列(2)：`customid` INTEGER NOT NULL | `userid` INTEGER NOT NULL

### 表 `svpndefaultusblist`
> 记录数 80 | 列(14)：`id` INTEGER | `usb_id` VARCHAR(255) | `device_ver` VARCHAR(255) | `desc` VARCHAR(255) | `type` INTEGER DEFAULT 0 | `quirk` integer DEFAULT 0 | `platform` integer DEFAULT 7 | `param` VARCHAR(128) DEFAULT '' | `resratio` VARCHAR(64) DEFAULT '' | `resetpart` VARCHAR(64) DEFAULT '' | `otherset` integer DEFAULT 0 | `camera_default_config` INTEGER DEFAULT 0 | `state` INTEGER DEFAULT 1 | `level` INTEGER DEFAULT 1

### 表 `svpnflashfilter`
> 记录数 0 | 列(3)：`id` INTEGER | `grpolicy_id` INTEGER | `filter_url` VARCHAR(1024)

### 表 `svpnflashredirect`
> 记录数 2 | 列(3)：`id` INTEGER | `grpolicy_id` INTEGER | `redirect_url` VARCHAR(1024)

### 表 `svpngraphwhitelist`
> 记录数 16 | 列(5)：`id` INTEGER | `grpolicy_id` INTEGER | `name` VARCHAR(96) NOT NULL | `type` VARCHAR(96) NOT NULL | `desc` VARCHAR(96)

### 表 `svpngroup`
> 记录数 4 | 列(19)：`id` INTEGER | `name` VARCHAR(156) NOT NULL | `note` VARCHAR(96) | `max_users` INTEGER DEFAULT 0 | `auth_type` INTEGER NOT NULL DEFAULT 0 | `auth_methods` INTEGER | `attributes` INTEGER | `is_special` INTEGER DEFAULT 0 | `ext_auth_id` INTEGER DEFAULT 0 | `token_svr_id` INTEGER DEFAULT 0 | `pgrpid` INTEGER DEFAULT 0 | `b_force_inherit_auth` char(1) DEFAULT '0' | `b_inherit_auth` char(1) DEFAULT '1' | `b_inherit_grpolicy` char(1) DEFAULT '1' | `b_inherit_prole` char(1) DEFAULT '1' | `grpolicy_id` INTEGER DEFAULT 0 | `b_force_inherit_grpolicy` CHAR(1) DEFAULT '0' | `bind_ou` VARCHAR(1024) NOT NULL DEFAULT '' | `area_id` INTEGER NOT NULL DEFAULT 0

### 表 `svpngrp_cert_dn`
> 记录数 0 | 列(3)：`grpid` INTEGER NOT NULL | `cert_dn` VARCHAR(256) NOT NULL DEFAULT '' | `caid` INTEGER DEFAULT -1

### 表 `svpngrp_ou`
> 记录数 0 | 列(4)：`grpid` INTEGER NOT NULL | `authsvrid` INTEGER NOT NULL | `bind_ou` VARCHAR(1024) NOT NULL DEFAULT '' | `include_child_ou` VARCHAR(1) DEFAULT 0

### 表 `svpngrp_radius`
> 记录数 0 | 列(3)：`grpid` INTEGER NOT NULL | `authsvrid` INTEGER NOT NULL | `auth_attr` VARCHAR(50) NOT NULL DEFAULT ''

### 表 `svpngrpolicy`
> 记录数 4 | 列(153)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `send_bandwidth_limit` INTEGER DEFAULT 0 | `recv_bandwidth_limit` INTEGER DEFAULT 0 | `tcpapplication_sessions_limit` INTEGER DEFAULT 0 | `surfing_history_erase_setting` INTEGER DEFAULT 0 | `service_setting` INTEGER DEFAULT 0 | `hardid_count_limit` INTEGER DEFAULT 0 | `default_rc_id` INTEGER DEFAULT NULL | `online_timeout` INTEGER DEFAULT 0 | `nologin_lockout_time` INTEGER DEFAULT 0 | `timeplan_name` VARCHAR(96) | `private_user_right_setting` INTEGER DEFAULT 0 | `sec_desktop_id` INTEGER | `remote_domain` VARCHAR(256) DEFAULT '' | `account_type` CHAR(1) DEFAULT '0' | `account_settings` INTEGER DEFAULT 1 | `device_settings` INTEGER DEFAULT 7 | `wingp_settings` INTEGER DEFAULT 1535 | `spice_settings` INTEGER DEFAULT 435 | `cache_level` INTEGER DEFAULT 2 | `jpeg_compression_rate` INTEGER DEFAULT 90 | `frame_rate` INTEGER DEFAULT 15 | `diskmapflowcontrol` INTEGER DEFAULT 0 | `clipflowcontrol` INTEGER DEFAULT 0 | `enable_apprules` INTEGER DEFAULT 2 | `ntfs_enable` INTEGER DEFAULT 0 | `rev_cpy_size` INTEGER DEFAULT 0 | `no_input_timeout` INTEGER DEFAULT 0 | `water_settings` INTEGER DEFAULT 0 | `waterMarkTypeface` INTEGER DEFAULT 30 | `waterMarkBoard` INTEGER DEFAULT 2 | `waterMarkTran` INTEGER DEFAULT 30 | `waterMarkBoardTran` INTEGER DEFAULT 30 | `waterMarkSlope` INTEGER DEFAULT 0 | `waterMarkContent` VARCHAR(46) DEFAULT '' | `waterMarkColor` VARCHAR(8) DEFAULT '0000FF' | `waterMarkBoardColor` VARCHAR(8) DEFAULT '0000FF' | `sec_style` INTEGER DEFAULT 4 | `spicec_setting_ex` INTEGER DEFAULT 0 | `clipflowup` INTEGER DEFAULT 300 | `clipflowdown` INTEGER DEFAULT 300 | `diskmapflowup` INTEGER DEFAULT 300 | `diskmapflowdown` INTEGER DEFAULT 300 | `usbmapflowup` INTEGER DEFAULT 300 | `usbmapflowdown` INTEGER DEFAULT 300 | `transport_protocol_2d` INTEGER DEFAULT 0 | `hedc_compress_rate` INTEGER DEFAULT 80 | `hedc_frame_rate` INTEGER DEFAULT 30 | `record_quality` INTEGER DEFAULT 2 | `playback_quality` INTEGER DEFAULT 2 | `remote_image_quality` INTEGER DEFAULT 80 | `dynamic_image_filter` INTEGER DEFAULT 0 | `cloud_disk_enable` INTEGER DEFAULT 0 | `clouddisk_priv_dir_id` INTEGER DEFAULT -1 | `com_num` VARCHAR(96) DEFAULT 'com2' | `clouddisk_pub_dir_id` INTEGER DEFAULT -1 | `frame_rate_3d` INTEGER DEFAULT 30 | `average_bitrate_3d` INTEGER DEFAULT 20 | `profile_level_3d` INTEGER DEFAULT 2 | `image_encode_format_3d` INTEGER DEFAULT 1 | `area_id` INTEGER NOT NULL DEFAULT 0 | `vm_mem_limit` INTEGER NOT NULL DEFAULT 8 | `vm_cpu_limit` INTEGER NOT NULL DEFAULT 4 | `vm_disk_limit` INTEGER NOT NULL DEFAULT 500 | `vm_disk_add_limit` INTEGER NOT NULL DEFAULT 200 | `self_service_setting` INTEGER NOT NULL DEFAULT 0 | `limit_login_ipgrp_id` INTEGER NOT NULL DEFAULT -1 | `vdi_spice_net_type` INTEGER DEFAULT 0 | `vdi_fqp_type` INTEGER DEFAULT 0 | `vdi_balance_best_video_quality` INTEGER DEFAULT 70 | `vdi_balance_best_video_fps` INTEGER DEFAULT 23 | `vdi_balance_worst_video_quality` INTEGER DEFAULT 52 | `vdi_balance_worst_video_fps` INTEGER DEFAULT 4 | `vdi_qpf_best_video_quality` INTEGER DEFAULT 70 | `vdi_qpf_best_video_fps` INTEGER DEFAULT 23 | `vdi_qpf_worst_video_quality` INTEGER DEFAULT 58 | `vdi_qpf_worst_video_fps` INTEGER DEFAULT 4 | `vdi_fpsf_best_video_quality` INTEGER DEFAULT 70 | `vdi_fpsf_best_video_fps` INTEGER DEFAULT 23 | `vdi_fpsf_worst_video_quality` INTEGER DEFAULT 36 | `vdi_fpsf_worst_video_fps` INTEGER DEFAULT 8 | `vdi_frame_smooth_max_delay` INTEGER DEFAULT 500 | `vdi_frame_smooth_reset_max_delay` INTEGER DEFAULT 500 | `vdi_frame_smooth_update_elapse` INTEGER DEFAULT 10000 | `vdi_spice_enc_method` INTEGER DEFAULT 3 | `vdi_spice_enc_policy` INTEGER DEFAULT 1023 | `vdi_refresh_delay` INTEGER DEFAULT 500 | `vdi_small_jpeg_pixels` INTEGER DEFAULT 40000 | `vdi_refresh_frame_jpeg444_quality` INTEGER DEFAULT 90 | `vdi_plz_encode_jpeg444_quality` INTEGER DEFAULT 80 | `lock_screen_less_cpu_time` INTEGER NOT NULL DEFAULT 10 | `vm_screensavers_time` INTEGER NOT NULL DEFAULT 5 | `screensavers_option` INTEGER NOT NULL DEFAULT 1 | `spice_settings_exp` INTEGER NOT NULL DEFAULT 2 | `auto_login` INTEGER DEFAULT 0 | `retain_time` INTEGER DEFAULT 0 | `smart_encoder_card_type` INTEGER DEFAULT 2 | `smart_encoder_video_coding_type` INTEGER DEFAULT 1 | `smart_encoder_avg_bitrate` INTEGER DEFAULT 2560 | `tci_usb_enable` INTEGER DEFAULT 0 | `tci_settings` INTEGER DEFAULT 0 | `user_profile_sync_data_size` INTEGER DEFAULT 30 | `vdi_enable_fqpc` INTEGER DEFAULT 0 | `priority` INTEGER NOT NULL DEFAULT -1 | `enable` INTEGER NOT NULL DEFAULT 1 | `no_keepalive_timeout` INTEGER DEFAULT 7200 | `upm_settings` INTEGER DEFAULT 84 | `camera_mode` INTEGER DEFAULT 2 | `camera_fps` INTEGER DEFAULT 20 | `camera_clarity` INTEGER DEFAULT 10 | `fslogix_policy` TEXT DEFAULT '' | `pc_image_encode_format_3d` INTEGER DEFAULT 1 | `pc_frame_rate_3d` INTEGER DEFAULT 40 | `pc_average_bitrate_3d` INTEGER DEFAULT 40 | `pc_settings` INTERGER DEFAULT 0 | `pc_water_settings` INTERGER DEFAULT 2 | `pcWaterMarkContent` VARCHAR(46) DEFAULT '涉密信息 严禁泄露' | `pcWaterMarkColor` VARCHAR(8) DEFAULT 'A8A8A8' | `pcWaterMarkBoardColor` VARCHAR(8) DEFAULT 'A8A8A8' | `pcWaterMarkTypeface` INTERGER DEFAULT 24 | `pcWaterMarkBoard` INTERGER DEFAULT 0 | `pcWaterMarkTran` INTERGER DEFAULT 82 | `pcWaterMarkBoardTran` INTERGER DEFAULT 100 | `pcWaterMarkSlope` INTERGER DEFAULT 45 | `pcSecStyle` INTERGER DEFAULT 4 | `pc_rev_cpy_size` INTERGER DEFAULT 0 | `pcWaterMarkLayout` INTERGER DEFAULT 2 | `pcWaterMarkFonttype` INTERGER DEFAULT 0 | `pc_cloud_disk_enable` INTEGER DEFAULT 0 | `pc_cloud_disk_pub_dir_id` INTEGER DEFAULT -1 | `pc_cloud_disk_priv_dir_id` INTEGER DEFAULT -1 | `pc_cloud_hide_local_disk` INTEGER DEFAULT 1 | `waterMarkFonttype` INTEGER DEFAULT 0 | `waterMarkLayout` INTEGER DEFAULT 0 | `vdi_frame_smooth_min_delay` INTEGER DEFAULT 0 | `enable_app_opt` INTEGER DEFAULT 0 | `sbc_nest_enable` INTEGER NOT NULL DEFAULT 0 | `virtual_print_software` INTEGER NOT NULL DEFAULT 0 | `max_qp_3d` INTEGER NOT NULL DEFAULT 35 | `rem_water_settings` INTERGER DEFAULT 2 | `remWaterMarkContent` VARCHAR(46) DEFAULT '涉密信息 严禁泄露' | `remWaterMarkColor` VARCHAR(8) DEFAULT 'A8A8A8' | `remWaterMarkBoardColor` VARCHAR(8) DEFAULT 'A8A8A8' | `remWaterMarkTypeface` INTERGER DEFAULT 24 | `remWaterMarkBoard` INTERGER DEFAULT 0 | `remWaterMarkTran` INTERGER DEFAULT 82 | `remWaterMarkBoardTran` INTERGER DEFAULT 100 | `remWaterMarkSlope` INTERGER DEFAULT 45 | `remSecStyle` INTERGER DEFAULT 4 | `remWaterMarkLayout` INTERGER DEFAULT 1 | `remWaterMarkFonttype` INTERGER DEFAULT 0

### 表 `svpngrpolicy_domain_user`
> 记录数 0 | 列(10)：`id` INTEGER | `objectGUID` VARCHAR (36) NOT NULL | `name` VARCHAR (96) NOT NULL | `account_name` VARCHAR (96) NOT NULL DEFAULT '' | `dn_name` VARCHAR (256) NOT NULL | `sec_group_name` VARCHAR (2048) NOT NULL | `domain` VARCHAR (96) NOT NULL | `owner` INTEGER NOT NULL | `policy_id` INTEGER | `ldap_server_id` INTEGER

### 表 `svpngrpolicy_grp`
> 记录数 1 | 列(3)：`id` INTEGER | `policy_id` INTEGER NOT NULL DEFAULT 0 | `group_id` INTEGER NOT NULL DEFAULT 0

### 表 `svpngrpolicy_ou`
> 记录数 0 | 列(7)：`id` INTEGER | `objectGUID` VARCHAR (36) NOT NULL | `name` VARCHAR (96) NOT NULL | `dn_name` VARCHAR (256) NOT NULL | `domain` VARCHAR (96) NOT NULL | `policy_id` INTEGER | `ldap_server_id` INTEGER

### 表 `svpngrpolicy_sec_group`
> 记录数 0 | 列(7)：`id` INTEGER | `objectGUID` VARCHAR (36) NOT NULL | `name` VARCHAR (96) NOT NULL | `domain` VARCHAR (96) NOT NULL | `parent_name` VARCHAR (2048) NOT NULL | `policy_id` INTEGER | `ldap_server_id` INTEGER

### 表 `svpngrpolicy_user`
> 记录数 0 | 列(3)：`id` INTEGER | `policy_id` INTEGER NOT NULL DEFAULT 0 | `user_id` INTEGER NOT NULL DEFAULT 0

### 表 `svpngrpolicy_vm`
> 记录数 0 | 列(3)：`id` INTEGER | `policy_id` INTEGER NOT NULL DEFAULT 0 | `vm_id` INTEGER NOT NULL DEFAULT 0

### 表 `svpnipallrc`
> 记录数 2 | 列(22)：`id` INTEGER NOT NULL | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `type` INTEGER | `protocol` INTEGER | `service` VARCHAR(96) | `host_from` VARCHAR(254) | `host_to` VARCHAR(254) | `port_from` INTEGER | `port_to` INTEGER | `hide` INTEGER | `app_path` VARCHAR(360) | `use_sso` INTEGER DEFAULT 0 | `rc_grp_id` integer DEFAULT 0 | `rc_sort_id` integer DEFAULT 99999 | `rc_logo` varchar(20) | `load_balance` VARCHAR(1) DEFAULT 0 | `use_ub` INTEGER DEFAULT 0 | `is_app_recursion` VARCHAR(1) DEFAULT 0 | `is_enable_lockfile` VARCHAR(1) DEFAULT 0 | `lock_proc_name` VARCHAR(256) DEFAULT '' | `lock_proc_md5` VARCHAR(33) DEFAULT ''

### 表 `svpnlockfilelist`
> 记录数 0 | 列(3)：`rcid` INTEGER DEFAULT 0 | `lock_file_name` VARCHAR(256) DEFAULT '' | `lock_file_md5` VARCHAR(33) DEFAULT ''

### 表 `svpnrapp_rcmap`
> 记录数 0 | 列(2)：`appid` INTEGER | `rcid` INTEGER

### 表 `svpnrapp_server`
> 记录数 0 | 列(22)：`id` INTEGER | `name` VARCHAR(100) NOT NULL | `note` VARCHAR(100) | `host` VARCHAR(16) | `port` INTEGER DEFAULT 7170 | `user` VARCHAR(100) | `pass` VARCHAR(156) | `use` CHAR(1) DEFAULT '1' | `max_session` INTEGER DEFAULT 0 | `type` CHAR(1) DEFAULT '0' | `grpid` INTEGER DEFAULT 0 | `taskid` INTEGER DEFAULT 0 | `vmid` VARCHAR(32) DEFAULT '' | `importstatus` INTEGER DEFAULT 0 | `importmsg` VARCHAR(100) DEFAULT '' | `uuid` VARCHAR(64) DEFAULT '' | `ftp_username` VARCHAR (100) DEFAULT '' | `ftp_password` VARCHAR (156) DEFAULT '' | `ftp_port` INTEGER DEFAULT 22 | `ftp_path` VARCHAR(260) DEFAULT '' | `vtpid` INTEGER | `restore_mode` VARCHAR(16)

### 表 `svpnrapp_server_grp`
> 记录数 2 | 列(5)：`id` INTEGER | `name` VARCHAR(156) NOT NULL | `note` VARCHAR(96) | `type` INTEGER DEFAULT 0 | `pgrpid` INTEGER DEFAULT 0

### 表 `svpnrapp_server_grp_info`
> 记录数 0 | 列(14)：`id` INTEGER | `grpid` INTEGER NOT NULL | `vtpid` INTEGER DEFAULT 0 | `tpl_id` VARCHAR(100) NOT NULL | `tpl_name` VARCHAR(100) NOT NULL | `max_session` INTEGER DEFAULT 0 | `attr` INTEGER DEFAULT 0 | `ldap_type` INTEGER DEFAULT 0 | `ldap_port` INTEGER DEFAULT -1 | `domain_host` VARCHAR(100) | `domain_name` VARCHAR(100) | `domain_admin` VARCHAR(100) | `domain_pwd` VARCHAR(100) | `ou_name` VARCHAR(100)

### 表 `svpnrapp_server_import_task`
> 记录数 0 | 列(7)：`id` INTEGER | `sgrpid` INTEGER NOT NULL | `vtpid` INTEGER DEFAULT 0 | `upid` VARCHAR(32) | `state` INTEGER DEFAULT 0 | `tpl_id` VARCHAR(100) | `taskmsg` VARCHAR(156)

### 表 `svpnrapp_server_power_plan`
> 记录数 0 | 列(5)：`id` INTEGER | `grpinfoid` INTEGER NOT NULL | `type` INTEGER DEFAULT 0 | `date` INTEGER DEFAULT 0 | `time` INTEGER DEFAULT 0

### 表 `svpnrapp_storage`
> 记录数 0 | 列(5)：`id` INTEGER | `name` VARCHAR(255) | `path` VARCHAR(768) | `sid` INTEGER | `type` CHAR(1) DEFAULT '0'

### 表 `svpnrapps`
> 记录数 0 | 列(6)：`id` INTEGER | `key` VARCHAR(255) | `name` VARCHAR(255) | `path` VARCHAR(4096) | `sid` INTEGER | `valid` CHAR(1) DEFAULT '1'

### 表 `svpnrapps_windows`
> 记录数 0 | 列(6)：`id` INTEGER | `key` VARCHAR(260) | `name` VARCHAR(260) | `path` VARCHAR(260) | `rcid` INTEGER | `sid` INTEGER DEFAULT 0

### 表 `svpnrc`
> 记录数 0 | 列(36)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `type` INTEGER | `protocol` INTEGER | `service` VARCHAR(96) | `main_host` VARCHAR(254) DEFAULT '' | `hide` INTEGER | `app_path` VARCHAR(720) | `use_sso` INTEGER DEFAULT 0 | `sso_req_method` VARCHAR(1) DEFAULT '1' | `sso_charset` VARCHAR(1) DEFAULT '0' | `rc_grp_id` integer DEFAULT 0 | `rc_sort_id` integer DEFAULT 99999 | `rc_logo` varchar(20) | `load_balance` VARCHAR(1) DEFAULT 0 | `use_ub` INTEGER DEFAULT 0 | `is_app_recursion` VARCHAR(1) DEFAULT 0 | `is_enable_lockfile` VARCHAR(1) DEFAULT 0 | `lock_proc_name` VARCHAR(256) DEFAULT '' | `lock_proc_md5` VARCHAR(33) DEFAULT '' | `is_disguise_ctrl` char(1) DEFAULT '0' | `url_acl_type` VARCHAR(1) NOT NULL DEFAULT 3 | `sso_policy_id` INTEGER NOT NULL DEFAULT 0 | `enable` char(1) DEFAULT '1' | `app_param` VARCHAR(768) DEFAULT '' | `attr` INTEGER DEFAULT 0 | `sso_delimiter` VARCHAR(1) DEFAULT '' | `grpNames` VARCHAR(32) DEFAULT '' | `grpIds` VARCHAR(100) DEFAULT '' | `rapps_type` INTEGER DEFAULT 0 | `cpu_cores` INTEGER NOT NULL DEFAULT 0 | `mem_size` INTEGER NOT NULL DEFAULT 0 | `work_mode` INTEGER NOT NULL DEFAULT 1 | `is_huge_page_enabled` INTEGER NOT NULL DEFAULT 1 | `is_l3cache_enabled` INTEGER NOT NULL DEFAULT 1

### 表 `svpnrc_addr`
> 记录数 0 | 列(6)：`host_from` VARCHAR(256) DEFAULT '' | `host_to` VARCHAR(256) DEFAULT '' | `port_from` INTEGER DEFAULT 0 | `port_to` INTEGER DEFAULT 0 | `enable_disguise` VARCHAR(1) DEFAULT 0 | `rcid` INTEGER NOT NULL

### 表 `svpnrc_args`
> 记录数 0 | 列(3)：`rcid` integer NOT NULL | `arg_name` varchar(50) NOT NULL | `arg_value` varchar(300) NOT NULL

### 表 `svpnrc_bwurl`
> 记录数 0 | 列(2)：`rcid` INTEGER NOT NULL | `url` VARCHAR(2048) DEFAULT ''

### 表 `svpnrc_easylink`
> 记录数 0 | 列(6)：`map_url` VARCHAR(254) DEFAULT '' | `map_port` INTEGER DEFAULT 0 | `mode` INTEGER DEFAULT 0 | `enable_rewrite` INTEGER DEFAULT 0 | `enable_easylink` INTEGER DEFAULT 0 | `rcid` INTEGER NOT NULL

### 表 `svpnrc_fileshare_user`
> 记录数 0 | 列(4)：`rcid` INTEGER | `username` VARCHAR(512) | `password` VARCHAR(364) | `active` VARCHAR(1) DEFAULT '0'

### 表 `svpnrcgrp`
> 记录数 4 | 列(9)：`id` INTEGER | `name` VARCHAR(96) | `note` VARCHAR(96) | `show_type` char(1) DEFAULT 0 | `is_show_note` char(1) DEFAULT 0 | `logo_width` INTEGER DEFAULT 0 | `logo_height` INTEGER DEFAULT 0 | `load_balance` VARCHAR(1) DEFAULT 0 | `enable` INTEGER DEFAULT 1

### 表 `svpnrole`
> 记录数 1 | 列(6)：`id` INTEGER | `name` VARCHAR(156) NOT NULL | `note` VARCHAR(96) | `role_type` INTEGER DEFAULT 0 | `enable` INTEGER DEFAULT 1 | `area_id` INTEGER NOT NULL DEFAULT 0

### 表 `svpnrole_authsec`
> 记录数 0 | 列(2)：`roleid` INTEGER NOT NULL | `secid` INTEGER NOT NULL

### 表 `svpnrole_grp`
> 记录数 0 | 列(2)：`roleid` INTEGER NOT NULL | `grpid` INTEGER NOT NULL

### 表 `svpnrole_policy_grp`
> 记录数 0 | 列(3)：`roleid` INTEGER NOT NULL | `authsvrid` INTEGER NOT NULL | `bind_policy_grp` VARCHAR(256) NOT NULL DEFAULT ''

### 表 `svpnrole_rc`
> 记录数 0 | 列(2)：`roleid` INTEGER NOT NULL | `rcid` INTEGER NOT NULL

### 表 `svpnrole_rcgrp`
> 记录数 0 | 列(2)：`roleid` INTEGER | `rcgrpid` INTEGER

### 表 `svpnrole_sec`
> 记录数 0 | 列(2)：`roleid` INTEGER NOT NULL | `secid` INTEGER NOT NULL

### 表 `svpnrole_user`
> 记录数 1 | 列(2)：`roleid` INTEGER NOT NULL | `userid` INTEGER NOT NULL

### 表 `svpnsec_grp`
> 记录数 0 | 列(3)：`associd` INTEGER NOT NULL | `secid` INTEGER NOT NULL | `type` CHAR(1)

### 表 `svpnsso`
> 记录数 0 | 列(4)：`userid` INTEGER | `rcid` INTEGER | `ssouser` VARCHAR(96) | `ssopwd` VARCHAR(152)

### 表 `svpntheme`
> 记录数 1 | 列(7)：`id` INTEGER | `type` INTEGER DEFAULT 1 | `name` VARCHAR(128) | `note` VARCHAR(2048) | `title` VARCHAR(128) | `page_msg` VARCHAR(3072) | `login_mode` INTEGER DEFAULT 0

### 表 `svpntpl`
> 记录数 2 | 列(14)：`id` INTEGER | `type` INTEGER | `name` VARCHAR(48) | `note` VARCHAR(48) | `tpl_id` INTEGER | `page_title` VARCHAR(300) | `page_logo` VARCHAR(20) | `page_msg` VARCHAR(3072) | `page_color` VARCHAR(8) | `login_mode` INTEGER DEFAULT 0 | `client_setup` INTEGER DEFAULT 0 | `svpn_tool` INTEGER DEFAULT 1 | `help_center` INTEGER DEFAULT 1 | `login_title` VARCHAR(128)

### 表 `svpnusbmaplist`
> 记录数 1 | 列(18)：`id` INTEGER | `grpolicy_id` INTEGER | `usb_id` VARCHAR(255) | `desc` VARCHAR(255) | `type` INTEGER DEFAULT 0 | `camera_default_config` INTEGER DEFAULT 0 | `quirk` integer DEFAULT 0 | `platform` integer DEFAULT 0 | `param` VARCHAR(128) DEFAULT '' | `resratio` VARCHAR(64) DEFAULT '' | `state` INTEGER DEFAULT 1 | `resetpart` VARCHAR(64) DEFAULT '' | `otherset` integer DEFAULT 0 | `device_ver` VARCHAR(32) DEFAULT '' | `level` INTEGER DEFAULT 1 | `usb_owner` INTEGER DEFAULT 0 | `rwmode` INTEGER DEFAULT 2 | `devtype` INTEGER DEFAULT 1

### 表 `svpnuser`
> 记录数 1 | 列(27)：`id` INTEGER | `name` VARCHAR(96) NOT NULL | `note` VARCHAR(96) | `passwd` VARCHAR(152) | `phone` VARCHAR(31) | `cert_sn` VARCHAR(100) | `grpid` INTEGER NOT NULL DEFAULT -1 | `crypto_key` char(16) | `allocateip` integer DEFAULT 0 | `b_inherit_auth` char(1) DEFAULT 1 | `b_inherit_grpolicy` char(1) DEFAULT 1 | `auth_methods` INTEGER DEFAULT 0 | `auth_type` INTEGER NOT NULL DEFAULT 0 | `ext_auth_id` INTERGER | `expire` INTEGER | `attributes` INTEGER | `pwd_last_change` INTEGER DEFAULT 0 | `token_svr_id` INTEGER DEFAULT 0 | `is_first_login` char(1) DEFAULT 1 | `lastlogin_time` INTEGER DEFAULT 0 | `last_active_time` INTEGER DEFAULT 0 | `grpolicy_id` INTEGER DEFAULT 0 | `caid` INTEGER DEFAULT -1 | `create_time` VARCHAR(20) DEFAULT NULL | `sec_key` VARCHAR(96) DEFAULT NULL | `is_bind_key` INTEGER DEFAULT 0 | `area_id` INTEGER NOT NULL DEFAULT 0

### 表 `svpnvdi_app_assign`
> 记录数 0 | 列(2)：`vdc_vm_id` INTEGER NOT NULL | `app_stack_id` INTEGER NOT NULL

### 表 `svpnvdi_app_assign_tpl`
> 记录数 0 | 列(3)：`vdc_tpl_id` INTEGER NOT NULL | `app_stack_id` INTEGER NOT NULL | `is_ok` INTEGER DEFAULT 0

### 表 `svpnvdi_app_info`
> 记录数 0 | 列(7)：`id` INTEGER NOT NULL | `app_stack_id` INTEGER NOT NULL | `name` VARCHAR(96) NOT NULL | `install_date` VARCHAR(64) DEFAULT '' | `version` VARCHAR(260) NOT NULL | `publisher` VARCHAR(260) NOT NULL | `install_location` VARCHAR(260) NOT NULL

### 表 `svpnvdi_app_stack`
> 记录数 0 | 列(9)：`id` INTEGER NOT NULL | `group_id` INTEGER NOT NULL | `appstack_pid` INTEGER NOT NULL | `status` INTEGER DEFAULT 1 | `reference` INTEGER DEFAULT 0 | `appstack_size` INTEGER DEFAULT 0 | `storage_pos_uuid` VARCHAR(256) NOT NULL | `storage_pos_diskid` VARCHAR(256) NOT NULL | `time` INTEGER DEFAULT 0

### 表 `svpnvdi_app_stack_group`
> 记录数 0 | 列(9)：`id` INTEGER NOT NULL | `type` INTEGER DEFAULT 0 | `record_tpl_id` INTEGER NOT NULL | `vtpctrl_id` INTEGER NOT NULL | `os_version` INTEGER DEFAULT 0 | `name` VARCHAR(96) NOT NULL | `description` varchar(256) DEFAULT '' | `storage_path` varchar(256) DEFAULT '' | `latest_version_id` INTEGER DEFAULT -1

### 表 `svpnvdi_app_stack_rc`
> 记录数 0 | 列(2)：`appstack_id` INTEGER NOT NULL | `rcid` INTEGER NOT NULL

### 表 `svpnvdi_app_stack_rcgrp`
> 记录数 0 | 列(2)：`appstack_id` INTEGER NOT NULL | `rcgrpid` INTEGER NOT NULL

### 表 `svpnvdi_app_stack_task`
> 记录数 0 | 列(4)：`appstack_id` INTEGER NOT NULL | `vm_id` INTEGER | `task_id` INTEGER NOT NULL | `notes` VARCHAR(256) DEFAULT ''

### 表 `svpnvdi_bat_opt_state`
> 记录数 0 | 列(11)：`id` INTEGER | `rcid` INTEGER DEFAULT 0 | `state` INTEGER DEFAULT 0 | `upid` VARCHAR(32) | `vtpid` INTEGER DEFAULT 0 | `posid` INTEGER DEFAULT 0 | `import` INTEGER DEFAULT 0 | `op_token` CHAR(128) | `imgid` CHAR(37) | `version` INTEGER NOT NULL DEFAULT 0 | `snapshot_policy_id` CHAR(37)

### 表 `svpnvdi_poweroff_plan`
> 记录数 0 | 列(4)：`id` INTEGER | `rcid` INTEGER NOT NULL | `date` INTEGER DEFAULT 0 | `time` INTEGER DEFAULT 0

### 表 `svpnvdi_rc_ex`
> 记录数 0 | 列(49)：`rcid` INTEGER | `name` VARCHAR(96) NOT NULL | `vm_name_offset` INTEGER | `vm_name` VARCHAR(96) NOT NULL | `vtpctrl_id` INTEGER NOT NULL | `tpl_host_id` VARCHAR(32) NOT NULL | `tpl_id` VARCHAR(32) NOT NULL | `tpl_name` VARCHAR(96) NOT NULL | `model` INTEGER DEFAULT 1 | `disksize` INTEGER DEFAULT 40 | `setflag` INTEGER DEFAULT 1 | `keeptime` INTEGER DEFAULT 30 | `power_action` INTEGER DEFAULT 0 | `login_name` VARCHAR(127) DEFAULT 'Administrator' | `login_psw` VARCHAR(127) | `domain_name` VARCHAR(64) | `domain_admin` VARCHAR(128) | `domain_admin_pwd` VARCHAR(128) | `wsus_advance` INTEGER DEFAULT 0 | `wsus_mode` INTEGER DEFAULT 0 | `is_pool_model` INTEGER DEFAULT 0 | `os_type` INTEGER DEFAULT 1 | `is_bind_vm_user` INTEGER DEFAULT 0 | `ou_name` VARCHAR(1024) NOT NULL DEFAULT '' | `bind_domain` VARCHAR(1024) NOT NULL DEFAULT '' | `full_bind_domain` VARCHAR(1024) NOT NULL DEFAULT '' | `is_add_to_user_group` INTEGER DEFAULT 0 | `svrDomAddr` VARCHAR(1024) NOT NULL DEFAULT '' | `auto_create_vdisk` INTEGER DEFAULT 0 | `vdisk_storage_id` VARCHAR(0) DEFAULT NULL | `vdisk_storage_name` VARCHAR(0) DEFAULT NULL | `vdisk_size` INTEGER DEFAULT 0 | `auto_relate_vdisk` INTEGER DEFAULT 0 | `maintain_vm_cnt` INTEGER DEFAULT 0 | `enable_free_vm` INTEGER DEFAULT 0 | `deploy_mode` INTEGER DEFAULT 0 | `ldap_type` INTEGER DEFAULT 0 | `ldap_port` INTEGER DEFAULT -1 | `time_unit` INTEGER NOT NULL DEFAULT 2 | `session_keeptime` INTEGER NOT NULL DEFAULT 60 | `session_keeptime_enable` INTEGER DEFAULT 0 | `keep_vdi_pwd_consistent` INTEGER DEFAULT 0 | `timed_poweroff_scope` INTERGER DEFAULT 1 | `vdisk_snapshot_policy_id` CHAR(37) DEFAULT '' | `vdisk_snapshot_policy_name` VARCHAR(100) DEFAULT '' | `pool_storage_id` VARCHAR(128) DEFAULT '' | `pool_storage_name` VARCHAR(256) DEFAULT '' | `pool_vtpctrl_id` INTEGER DEFAULT 0 | `enable_pool_personal_disk` INTEGER DEFAULT 0

### 表 `svpnvdi_task_using_object`
> 记录数 0 | 列(4)：`task_id` INTEGER NOT NULL | `object_type` INTEGER NOT NULL | `object_value` VARCHAR(128) NOT NULL | `notes` VARCHAR(256) DEFAULT ''

### 表 `svpnvdi_time_plan`
> 记录数 0 | 列(4)：`id` INTEGER | `rcid` INTEGER NOT NULL | `date` INTEGER DEFAULT 0 | `time` INTEGER DEFAULT 0

### 表 `svpnvdi_usbredir`
> 记录数 0 | 列(5)：`id` INTEGER | `usbid` INTEGER NOT NULL | `user_name` VARCHAR(96) NOT NULL | `is_extern` INTEGER NOT NULL DEFAULT 0 | `rcid` INTEGER NOT NULL

### 表 `svpnvdi_vm`
> 记录数 0 | 列(35)：`id` INTEGER | `name` VARCHAR(96) | `rcid` INTEGER NOT NULL | `vtpctrl_id` INTEGER NOT NULL | `host_id` VARCHAR(32) NOT NULL | `vmid` VARCHAR(32) | `posid` INTEGER NOT NULL | `state` INTEGER DEFAULT 1 | `randomkey` INTEGER NOT NULL | `diskkey` VARCHAR(16) NOT NULL | `lastlogontime` INTEGER DEFAULT 0 | `err_msg` VARCHAR(96) DEFAULT '' | `own_psw` INTEGER DEFAULT 0 | `is_used` INTEGER DEFAULT 0 | `late_user` VARCHAR(96) DEFAULT '' | `name_mode` INTEGER DEFAULT 2 | `flags` INTEGER DEFAULT 0 | `vm_user_lictype` INTEGER DEFAULT 0 | `attr` INTEGER DEFAULT 0 | `is_enable_grppolicy` INTEGER DEFAULT 0 | `grp_policy_id` INTEGER | `area_id` INTEGER NOT NULL DEFAULT 0 | `deploy_mode` INTEGER DEFAULT 0 | `fully_clone_process` INTEGER DEFAULT 0 | `agent_err_msg` VARCHAR(256) DEFAULT '' | `vdhooktype` INTEGER DEFAULT 1 | `in_idle_exclude_list` INTEGER NOT NULL DEFAULT 0 | `last_logout_time` INTEGER NOT NULL DEFAULT 0 | `tpl_ver` INTEGER NOT NULL DEFAULT 0 | `hidden_disk` INTEGER NOT NULL DEFAULT 0 | `restore_mode` NVARCHAR(8) NOT NULL DEFAULT 'TEMPLATE' | `is_nested_virtualization_enabled` INTEGER NOT NULL DEFAULT 0 | `is_dual_screen_enabled` INTEGER NOT NULL DEFAULT 0 | `display_screen` VARCHAR(16) NOT NULL DEFAULT 'DISPLAY_1K' | `display_name` VARCHAR(96) DEFAULT ''

### 表 `svpnvdi_vm_ip`
> 记录数 0 | 列(15)：`vm_id` INTEGER NOT NULL | `disable_modify` INTEGER NOT NULL DEFAULT 0 | `ipaddress` INTEGER | `subnetmask` INTEGER | `defaultgateway` INTEGER | `nameserver` INTEGER | `reserve_nameserver` INTEGER | `svpnvdi_vm_ip` INTEGER DEFAULT 1 | `state` INTEGER DEFAULT 1 | `ipv6_addr` VARCHAR(46) DEFAULT '' | `ipv6_gateway` VARCHAR(46) DEFAULT '' | `ipv6_nameserver` VARCHAR(46) DEFAULT '' | `ipv6_reserve_nameserver` VARCHAR(46) DEFAULT '' | `ipv6_subnet_prefix` INTEGER DEFAULT 0 | `ipv6_addr_mode` INTEGER DEFAULT 2

### 表 `svpnvdi_vm_user`
> 记录数 0 | 列(12)：`id` INTEGER NOT NULL | `typename` VARCHAR(64) NOT NULL | `rcid` INTEGER NOT NULL | `vm_id` INTEGER NOT NULL | `is_extern` INTEGER DEFAULT 0 | `user_name` VARCHAR(96) NOT NULL | `session_id` VARCHAR(32) | `tpl_token` VARCHAR(64) | `status` VARCHAR(64) NOT NULL | `created_at` timestamp | `updated_at` timestamp | `auth_server_id` INTEGER DEFAULT -1

### 表 `svpnvdi_vm_user_back`
> 记录数 0 | 列(7)：`id` INTEGER | `user_name` VARCHAR(96) NOT NULL | `vmid` VARCHAR(32) NOT NULL | `is_extern` INTEGER DEFAULT 0 | `auth_server_id` INTEGER DEFAULT -1 | `del_time` INTEGER | `vmname` VARCHAR(96)

### 表 `svpnvdi_workstation`
> 记录数 0 | 列(26)：`id` INTEGER | `uuid` VARCHAR(32) NOT NULL | `name` VARCHAR(96) | `description` VARCHAR(128) | `ip` VARCHAR(45) | `mac` VARCHAR(17) | `area_id` INTEGER NOT NULL DEFAULT 0 | `lock_alloc` INTEGER DEFAULT 0 | `agent_version` VARCHAR(32) | `computer_name` VARCHAR(32) | `last_login_user` VARCHAR(96) | `last_login_time` INTEGER | `last_login_client` VARCHAR(80) | `last_logout_user` VARCHAR(96) | `last_logout_time` INTEGER | `able_remote_wakeup` INTEGER | `cpu_core_per` INTEGER | `cpu_num` INTEGER | `mem_total` INTEGER | `graphic_mem_total` INTEGER | `disk_total` INTEGER | `connecting_state` INTEGER DEFAULT 0 | `cpu_usage` INTEGER | `mem_usage` INTEGER | `graphic_mem_usage` INTEGER | `disk_usage` INTEGER

### 表 `svpnvdi_workstation_cfg`
> 记录数 0 | 列(4)：`key` VARCHAR(64) | `description` VARCHAR(128) | `val_num` INTEGER | `val_str` VARCHAR

### 表 `svpnvdi_workstation_rc`
> 记录数 0 | 列(2)：`uuid` VARCHAR(32) NOT NULL | `rcid` INTEGER NOT NULL

### 表 `svpnvdi_workstation_using`
> 记录数 0 | 列(6)：`uuid` VARCHAR(32) NOT NULL | `user_name` VARCHAR(96) NOT NULL | `rcid` INTEGER NOT NULL | `auth_server_id` INTEGER DEFAULT -1 | `start_using_time` INTEGER | `stop_using_time` INTEGER

### 表 `svpnvideolist`
> 记录数 49 | 列(7)：`id` INTEGER | `grpolicy_id` INTEGER | `name` VARCHAR(96) NOT NULL | `process_type` INTEGER NOT NULL | `process_value` INTEGER | `enable_state` INTEGER DEFAULT 1 | `is_default` INTEGER DEFAULT 0

### 表 `svpnvm_postion`
> 记录数 0 | 列(15)：`id` INTEGER | `rcid` INTEGER NOT NULL | `pos_host_id` VARCHAR(32) NOT NULL | `pos_file_id` VARCHAR(32) | `operating_pos_name` VARCHAR(256) NOT NULL | `storage_pos_id` VARCHAR(256) NOT NULL | `storage_pos_name` VARCHAR(256) NOT NULL | `disk_private_id` VARCHAR(256) | `disk_private_name` VARCHAR(256) | `network_id` VARCHAR(256) NOT NULL | `network_name` VARCHAR(256) NOT NULL | `import` INTEGER DEFAULT 0 | `wsus_name` VARCHAR(128) | `wsus_id` INTEGER DEFAULT -1 | `storage_policy_id` VARCHAR(16) DEFAULT ''

### 表 `svpnvm_postion_network_convert`
> 记录数 0 | 列(4)：`id` INTEGER | `postion_id` INTEGER | `vtp_id` INTEGER | `network_name` VARCHAR(256) NOT NULL

### 表 `svpnvm_recover_task`
> 记录数 0 | 列(6)：`id` INTEGER | `vmid` VARCHAR(64) | `snapshot_id` VARCHAR(40) | `snapshot_name` VARCHAR(90) | `upid` VARCHAR(256) | `flag` INTEGER DEFAULT 0

### 表 `svpnvtp_ctrl`
> 记录数 0 | 列(13)：`id` INTEGER | `name` VARCHAR(64) | `note` VARCHAR(127) | `addr` VARCHAR(1024) | `type` INTEGER DEFAULT 0 | `login_name` VARCHAR(256) | `login_psw` VARCHAR(256) | `vmp_keyid` VARCHAR(64) DEFAULT '' | `vmp_status` INTEGER DEFAULT 0 | `is_set_vtp_configs` INTEGER DEFAULT 0 | `access_key` text | `secret_key` text | `enable` INTEGER DEFAULT 0

### 表 `tempauth_file_export_cfg`
> 记录数 0 | 列(8)：`id` INTEGER | `tempauth_id` INTEGER | `settings` INTEGER DEFAULT 0 | `single_file_size_max` INTEGER DEFAULT 10 | `single_export_count_max` INTEGER DEFAULT 5 | `a_hour_file_count_max` INTEGER DEFAULT 25 | `work_time` VARCHAR(128) | `audit_notice_str` VARCHAR(256)

### 表 `tempauth_usbmaplist`
> 记录数 0 | 列(18)：`id` INTEGER | `tempauth_id` INTEGER | `usb_id` VARCHAR(255) | `desc` VARCHAR(255) | `type` INTEGER DEFAULT 0 | `camera_default_config` INTEGER DEFAULT 0 | `quirk` integer DEFAULT 0 | `platform` integer DEFAULT 0 | `param` VARCHAR(128) DEFAULT '' | `resratio` VARCHAR(64) DEFAULT '' | `state` INTEGER DEFAULT 1 | `resetpart` VARCHAR(64) DEFAULT '' | `otherset` integer DEFAULT 0 | `device_ver` VARCHAR(32) DEFAULT '' | `level` INTEGER DEFAULT 1 | `usb_owner` INTEGER DEFAULT 0 | `rwmode` INTEGER DEFAULT 2 | `devtype` INTEGER DEFAULT 1

### 表 `temporary_authority`
> 记录数 0 | 列(13)：`id` INTEGER | `reason` VARCHAR(256) NOT NULL | `btimestamp` INTEGER DEFAULT 0 | `etimestamp` INTEGER DEFAULT 0 | `spice_settings` INTEGER DEFAULT 0 | `rev_cpy_size` INTEGER DEFAULT 128 | `otimestamp` INTEGER DEFAULT 0 | `enable_apprules` INTEGER DEFAULT 1 | `area_id` INTEGER NOT NULL DEFAULT 0 | `spice_setting_ex` INTEGER NOT NULL DEFAULT 0 | `spice_settings_exp` INTEGER DEFAULT 0 | `name` VARCHAR(96) | `priority` INTEGER NOT NULL DEFAULT 1

### 表 `temporary_domain_user`
> 记录数 0 | 列(10)：`id` INTEGER | `objectGUID` VARCHAR (36) NOT NULL | `name` VARCHAR (96) NOT NULL | `account_name` VARCHAR (96) NOT NULL DEFAULT '' | `dn_name` VARCHAR (256) NOT NULL | `sec_group_name` VARCHAR (2048) NOT NULL | `domain` VARCHAR (96) NOT NULL | `owner` INTEGER NOT NULL | `ta_id` INTEGER | `ldap_server_id` INTEGER

### 表 `temporary_grp`
> 记录数 0 | 列(3)：`id` INTEGER | `ta_id` INTEGER NOT NULL DEFAULT 0 | `group_id` INTEGER NOT NULL DEFAULT 0

### 表 `temporary_ou`
> 记录数 0 | 列(7)：`id` INTEGER | `objectGUID` VARCHAR (36) NOT NULL | `name` VARCHAR (96) NOT NULL | `dn_name` VARCHAR (256) NOT NULL | `domain` VARCHAR (96) NOT NULL | `ta_id` INTEGER | `ldap_server_id` INTEGER

### 表 `temporary_sec_group`
> 记录数 0 | 列(7)：`id` INTEGER | `objectGUID` VARCHAR (36) NOT NULL | `name` VARCHAR (96) NOT NULL | `domain` VARCHAR (96) NOT NULL | `parent_name` VARCHAR (2048) NOT NULL | `ta_id` INTEGER | `ldap_server_id` INTEGER

### 表 `themeused`
> 记录数 1 | 列(3)：`id` INTEGER | `theme_id` INTEGER | `theme_name` VARCHAR(128)

### 表 `totp_user`
> 记录数 0 | 列(8)：`id` INTEGER | `user_name` VARCHAR(96) NOT NULL | `user_type` INTEGER DEFAULT 0 | `auth_type` INTEGER DEFAULT 0 | `bind_time` INTEGER DEFAULT 0 | `user_group` INTEGER DEFAULT -1 | `totp_secret` VARCHAR(96) DEFAULT NULL | `auth_server_id` INTEGER DEFAULT -1

### 表 `ubdpinfo`
> 记录数 0 | 列(6)：`rcid` INTEGER DEFAULT 0 | `ubprotocol` varchar(1) DEFAULT -1 | `ubcharset` varchar(1) DEFAULT 0 | `ubdllpath` varchar(260) DEFAULT 'DefaultParser.dll' | `ubdllmd5` varchar(64) | `note` VARCHAR(1024)

### 表 `ubgeneral`
> 记录数 0 | 列(6)：`rcid` INTEGER DEFAULT 0 | `head` VARCHAR(512) | `offsetstr` VARCHAR(10) | `offset` INTEGER DEFAULT 0 | `namesize` INTEGER DEFAULT 0 | `endstr` VARCHAR(10)

### 表 `ubhttp`
> 记录数 0 | 列(4)：`rcid` INTEGER DEFAULT 0 | `host` INTEGER DEFAULT -1 | `path` VARCHAR(508) | `name` VARCHAR(96)

### 表 `upm_start_with_system_info`
> 记录数 0 | 列(8)：`id` INTEGER | `name` VARCHAR(256) DEFAULT '' | `path` VARCHAR(512) DEFAULT '' | `type` INTEGER DEFAULT 0 | `desc` VARCHAR(256) DEFAULT '' | `grpolicy_id` INTEGER | `status` INTEGER DEFAULT 1 | `path_type` INTEGER DEFAULT 0

### 表 `upm_store`
> 记录数 0 | 列(6)：`id` INTEGER | `grpolicy_id` INTEGER | `store_type` INTEGER | `disk_type` INTEGER | `third_party_disk_path` VARCHAR(256) | `upm_disk_id` INTEGER

### 表 `user_profile_rule`
> 记录数 66 | 列(11)：`id` INTEGER | `name` VARCHAR(256) DEFAULT '' | `path` VARCHAR(512) DEFAULT '' | `type` INTEGER DEFAULT 0 | `desc` VARCHAR(256) DEFAULT '' | `grpolicy_id` INTEGER DEFAULT 0 | `status` INTEGER DEFAULT 1 | `path_type` INTEGER DEFAULT 0 | `enable_white_list` INTEGER DEFAULT 0 | `white_list_file` VARCHAR(512) DEFAULT '' | `white_list_dir` VARCHAR(512) DEFAULT ''

### 表 `user_ta_map`
> 记录数 0 | 列(6)：`id` INTEGER | `username` VARCHAR(96) NOT NULL | `is_extern` INTEGER DEFAULT 0 | `ta_id` INTEGER DEFAULT -1 | `is_effective` INTEGER DEFAULT 0 | `user_id` INTEGER NOT NULL DEFAULT -1

### 表 `vdisk`
> 记录数 0 | 列(16)：`id` INTEGER | `name` VARCHAR (128) NOT NULL | `vtp_disk_id` VARCHAR(40) DEFAULT '' | `vtpctrl_id` INTEGER NOT NULL | `storage_id` VARCHAR(128) DEFAULT '' | `storage_name` VARCHAR(256) | `pre_used_time` INTEGER DEFAULT -1 | `total_size` INTEGER DEFAULT 0 | `used_size` INTEGER DEFAULT 0 | `status` INTEGER DEFAULT 0 | `snapshot_policy_id` CHAR(37) DEFAULT '' | `update_time` INTEGER DEFAULT -1 | `create_time` INTEGER DEFAULT -1 | `label1` VARCHAR(96) DEFAULT '' | `mounted_in_vm_id` INTEGER DEFAULT 0 | `application_type` vchar(40) DEFAULT 'POOL_DISK'

### 表 `vdisk_add_task`
> 记录数 0 | 列(14)：`id` INTEGER | `rcid` INTEGER | `storage_id` VARCHAR(128) | `storage_name` VARCHAR(128) | `size` INTEGER DEFAULT 0 | `number` INTEGER DEFAULT 0 | `status` INTEGER DEFAULT 19 | `upid` VARCHAR(256) DEFAULT '' | `progress` INTEGER DEFAULT 0 | `succ_num` INTEGER DEFAULT 0 | `fail_num` INTEGER DEFAULT 0 | `errmsg` VARCHAR DEFAULT '' | `start_time` INTEGER DEFAULT -1 | `end_time` INTEGER DEFAULT -1

### 表 `vdisk_delete_task`
> 记录数 0 | 列(11)：`id` INTEGER | `rcid` INTEGER NOT NULL | `vtpctrl_id` INTEGER NOT NULL | `vtp_vdisk_ids` varchar(40) NOT NULL | `status` INTEGER DEFAULT 22 | `total_num` INTEGER DEFAULT 0 | `succ_num` INTEGER DEFAULT 0 | `fail_num` INTEGER DEFAULT 0 | `errmsg` VARCHAR DEFAULT '' | `start_time` INTEGER DEFAULT -1 | `end_time` INTEGER DEFAULT -1

### 表 `view_personal_vdisk`
> 记录数 0 | 列(18)：`id` INTEGER | `rcid` INTEGER | `vdisk_id` INTEGER | `apply_user_name` varchar(96) | `auth_server_id` INTEGER | `bind_type` INTEGER | `view_status` INTEGER | `create_time` INTEGER | `update_time` INTEGER | `disk_name` VARCHAR (128) | `storage_id` VARCHAR(128) | `storage_name` VARCHAR(256) | `pre_used_time` INTEGER | `disk_size` - | `disk_size_used` INTEGER | `disk_use` - | `area_name` VARCHAR(256) | `area_id` INTEGER

### 表 `view_resource`
> 记录数 0 | 列(25)：`id` INTEGER | `name` VARCHAR(96) | `service` VARCHAR(96) | `enable` char(1) | `work_mode` INTEGER | `is_pool_model` INTEGER | `enable_free_vm` INTEGER | `maintain_vm_cnt` INTEGER | `setflag` INTEGER | `keeptime` INTEGER | `power_action` INTEGER | `model` INTEGER | `os_type` INTEGER | `vm_name` VARCHAR(96) | `auto_create_vdisk` INTEGER | `auto_relate_vdisk` INTEGER | `pool_storage_id` VARCHAR(128) | `pool_storage_name` VARCHAR(256) | `vdisk_size` INTEGER | `vdisk_snapshot_policy_id` CHAR(37) | `pool_vtpctrl_id` INTEGER | `enable_pool_personal_disk` INTEGER | `timed_poweroff_scope` INTERGER | `area_name` VARCHAR(256) | `area_id` INTEGER

### 表 `vm_allocated_pos`
> 记录数 0 | 列(2)：`vm_name` VARCHAR(11) NOT NULL | `cur_allocated_pos` INT NOT NULL

### 表 `vm_expansion_application`
> 记录数 0 | 列(29)：`id` INTEGER | `vm_id` INTEGER | `vm_name` VARCHAR(96) | `rc_name` VARCHAR(96) | `user_name` VARCHAR(96) | `user_grp_id` INTEGER NOT NULL | `user_grp_name` VARCHAR(156) | `vtp_ctrl_id` INTEGER NOT NULL | `is_pool_mode` INTEGER | `cur_cpu` INTEGER | `apply_cpu` INTEGER | `cur_mem` INTEGER | `apply_mem` INTEGER | `cur_disk` INTEGER | `cur_used_disk` INTEGER | `apply_disk` INTEGER | `apply_disk_name` VARCHAR(32) | `vdisk_id` INTEGER | `apply_reason` VARCHAR(256) | `apply_time` INTEGER | `approve_time` INTEGER | `approve_reason` VARCHAR(256) | `status` INTEGER | `approve_admin_id` INTEGER | `approve_admin_name` VARCHAR(96) | `approve_admin_tel` VARCHAR(31) | `approve_admin_email` VARCHAR(96) | `disk_type` INTEGER | `is_edit_by_admin` INTEGER DEFAULT 0

### 表 `vm_reset_psw`
> 记录数 0 | 列(4)：`vm_id` INTEGER NOT NULL | `password` VARCHAR(128) DEFAULT '' | `username` VARCHAR(128) DEFAULT '' | `set_flag` INTEGER DEFAULT 0

### 表 `vm_to_full_clone_task`
> 记录数 0 | 列(6)：`id` INTEGER | `vmids` VARCHAR(32) NOT NULL | `vtpctrl_id` INTEGER NOT NULL | `status` INTEGER DEFAULT 52 | `upid` VARCHAR(256) | `process` INTEGER DEFAULT 0

### 表 `vtp_global_settings`
> 记录数 1 | 列(2)：`camera_num_of_spice` INT NOT NULL | `vdc_id` TEXT

### 表 `wsus_conf`
> 记录数 0 | 列(21)：`wsusconf_id` INTEGER | `enable` INTEGER DEFAULT 0 | `usewuserver` INTEGER DEFAULT -1 | `wuserver` VARCHAR(260) DEFAULT "" | `wustatusserver` VARCHAR(260) DEFAULT "" | `updateserviceurlalternate` VARCHAR(260) DEFAULT "" | `fillemptycontenturls` INTEGER DEFAULT 0 | `auoptions` INTEGER DEFAULT -1 | `noautoupdate` INTEGER DEFAULT -1 | `automaticmaintenancetnabled` INTEGER DEFAULT 0 | `scheduledinstallday` INTEGER DEFAULT -1 | `scheduledinstalltime` INTEGER DEFAULT -1 | `detectionfrequency` INTEGER DEFAULT -1 | `detectionfrequencyenabled` INTEGER DEFAULT -1 | `targetgroup` VARCHAR(260) DEFAULT "" | `targetgroupenabled` INTEGER DEFAULT -1 | `autoinstallminorupdates` INTEGER DEFAULT -1 | `elevatenonadmins` INTEGER DEFAULT -1 | `noautorebootwithloggedonusers` INTEGER DEFAULT -1 | `name` VARCHAR(260) DEFAULT "" | `note` VARCHAR(260) DEFAULT ""

### 表 `wsusconf_rc_bind`
> 记录数 0 | 列(2)：`rc_id` INTEGER | `wsusconf_id` INTEGER

### 表 `wsusconf_rc_grp_bind`
> 记录数 0 | 列(2)：`rc_grp_id` INTEGER | `wsusconf_id` INTEGER

### 表 `wsusconf_vm_bind`
> 记录数 0 | 列(3)：`vm_id` INTEGER | `wsusconf_id` INTEGER | `wsusconf_status` INTEGER DEFAULT 0

## 12. db/sqlite3/sys_state_log_ori.sq3

**完整路径**：`/sf/data/db/sqlite3/sys_state_log_ori.sq3`

**表数量**：7

### 表 `sys_cache`
> 记录数 0 | 列(6)：`time` INTEGER NOT NULL | `bef_upload` VARCHAR(20) DEFAULT '0' | `bef_download` VARCHAR(20) DEFAULT '0' | `after_upload` VARCHAR(20) DEFAULT '0' | `after_download` VARCHAR(20) DEFAULT '0' | `count` INTEGER NOT NULL

### 表 `sys_con`
> 记录数 0 | 列(3)：`time` INTEGER NOT NULL | `connections` INTEGER NOT NULL | `count` INTEGER NOT NULL

### 表 `sys_cpu`
> 记录数 0 | 列(2)：`time` INTEGER NOT NULL | `usage` INTEGER NOT NULL

### 表 `sys_flow`
> 记录数 0 | 列(5)：`time` INTEGER NOT NULL | `upload` INTEGER NOT NULL | `download` INTEGER NOT NULL | `path` INTEGER NOT NULL | `count` INTEGER NOT NULL

### 表 `sys_route`
> 记录数 0 | 列(5)：`id` INTEGER NOT NULL | `ip` varchar(50) DEFAULT '' | `upload` INTEGER NOT NULL | `download` INTEGER NOT NULL | `state` INTEGER NOT NULL

### 表 `sys_undefine`
> 记录数 0 | 列(2)：`type` INTEGER NOT NULL | `value` INTEGER NOT NULL

### 表 `sys_user`
> 记录数 0 | 列(3)：`time` INTEGER NOT NULL | `online_users` INTEGER NOT NULL | `count` INTEGER NOT NULL

## 13. db/sqlite3/sys_state_log.sq3

**完整路径**：`/sf/data/db/sqlite3/sys_state_log.sq3`

**表数量**：7

### 表 `sys_cache`
> 记录数 0 | 列(6)：`time` INTEGER NOT NULL | `bef_upload` VARCHAR(20) DEFAULT '0' | `bef_download` VARCHAR(20) DEFAULT '0' | `after_upload` VARCHAR(20) DEFAULT '0' | `after_download` VARCHAR(20) DEFAULT '0' | `count` INTEGER NOT NULL

### 表 `sys_con`
> 记录数 170 | 列(3)：`time` INTEGER NOT NULL | `connections` INTEGER NOT NULL | `count` INTEGER NOT NULL

### 表 `sys_cpu`
> 记录数 60 | 列(2)：`time` INTEGER NOT NULL | `usage` INTEGER NOT NULL

### 表 `sys_flow`
> 记录数 170 | 列(5)：`time` INTEGER NOT NULL | `upload` INTEGER NOT NULL | `download` INTEGER NOT NULL | `path` INTEGER NOT NULL | `count` INTEGER NOT NULL

### 表 `sys_route`
> 记录数 1 | 列(5)：`id` INTEGER NOT NULL | `ip` varchar(50) DEFAULT '' | `upload` INTEGER NOT NULL | `download` INTEGER NOT NULL | `state` INTEGER NOT NULL

### 表 `sys_undefine`
> 记录数 22 | 列(2)：`type` INTEGER NOT NULL | `value` INTEGER NOT NULL

### 表 `sys_user`
> 记录数 178 | 列(3)：`time` INTEGER NOT NULL | `online_users` VARCHAR(128) NOT NULL | `count` INTEGER NOT NULL

## 14. db/sqlite3/tcdb.sq3

**完整路径**：`/sf/data/db/sqlite3/tcdb.sq3`

**表数量**：6

### 表 `exrights`
> 记录数 0 | 列(3)：`tcid` INTEGER | `rightmask` INTEGER DEFAULT 0 | `rights` INTEGER DEFAULT 0

### 表 `tc_bind_ip`
> 记录数 0 | 列(3)：`id` INTEGER | `tcid` INTEGER NOT NULL | `ip` INTEGER NOT NULL

### 表 `tc_time_plan`
> 记录数 0 | 列(5)：`id` INTEGER | `grpid` INTEGER NOT NULL | `date` INTEGER DEFAULT 0 | `time` INTEGER DEFAULT 0 | `flag` INTEGER DEFAULT 0

### 表 `tcgrp`
> 记录数 1 | 列(7)：`id` INTEGER | `name` VARCHAR(96) | `setflag` INTEGER DEFAULT 0 | `enable_coursetable` INTEGER DEFAULT 0 | `coursetable_id` INTEGER DEFAULT -1 | `stu_current_rcid` INTEGER DEFAULT -1 | `area_id` INTEGER NOT NULL DEFAULT 0

### 表 `tcinfo`
> 记录数 3 | 列(33)：`id` INTEGER | `hardsn` VARCHAR(64) NOT NULL | `devname` VARCHAR(128) DEFAULT "" | `note` VARCHAR(128) DEFAULT "" | `attr` INTEGER DEFAULT 0 | `ipaddr` VARCHAR(16) | `ipint` INTEGER | `mac` VARCHAR(20) NOT NULL | `netmask` VARCHAR(16) | `gateway` VARCHAR(16) | `dns1` VARCHAR(16) | `dns2` VARCHAR(16) | `last_uname` VARCHAR(96) DEFAULT "" | `last_time` INTEGER DEFAULT 0 | `state` INTEGER DEFAULT 0 | `timeout` INTEGER DEFAULT 0 | `nodeip` INTEGER | `sysversion` VARCHAR(32) DEFAULT "" | `platform` INTEGER DEFAULT 0 | `grp_id` INTEGER NOT NULL DEFAULT 0 | `devrole` INTEGER DEFAULT 0 | `area_id` INTEGER NOT NULL DEFAULT 0 | `bind_ip_setting` INTEGER DEFAULT 0 | `real_ip_addr` VARCHAR(16) DEFAULT '' | `real_ip_int` INTEGER DEFAULT 0 | `box_type` VARCHAR(32) DEFAULT '-' | `real_ipv6_addr` VARCHAR(46) DEFAULT '' | `ipv6_gw` VARCHAR(46) DEFAULT '' | `ipv6_dns1` VARCHAR(46) DEFAULT '' | `ipv6_dns2` VARCHAR(46) DEFAULT '' | `ipv6_subnet_prefix` VARCHAR(4) DEFAULT '' | `ipv6_enable` INTEGER DEFAULT 0 | `ipv6_attr` INTEGER DEFAULT 2

### 表 `tcsetting`
> 记录数 0 | 列(17)：`id` INTEGER | `tcid` INTEGER | `setflag` INTEGER DEFAULT 0 | `devname` VARCHAR(128) | `attr` INTEGER DEFAULT 0 | `ipaddr` VARCHAR(16) | `netmask` INTEGER | `gateway` VARCHAR(16) | `dns1` VARCHAR(16) | `dns2` VARCHAR(16) | `ipv6_addr` VARCHAR(46) DEFAULT '' | `ipv6_gw` VARCHAR(46) DEFAULT '' | `ipv6_dns1` VARCHAR(46) DEFAULT '' | `ipv6_dns2` VARCHAR(46) DEFAULT '' | `ipv6_subnet_prefix` VARCHAR(4) DEFAULT '' | `ipv6_enable` INTEGER DEFAULT 0 | `ipv6_attr` INTEGER DEFAULT 2

## 15. dc/dcagent.sq3

**完整路径**：`/sf/data/dc/dcagent.sq3`

**表数量**：4

### 表 `dcdata`
> 记录数 0 | 列(4)：`id` INTEGER | `type` INTEGER | `data` VARCHAR(1024) | `log_time` TIMESTAMP DEFAULT datetime('now', 'localtime')

### 表 `resource_used_info`
> 记录数 0 | 列(18)：`id` INTEGER | `user_id` INTEGER DEFAULT 0 | `user_name` VARCHAR(96) NOT NULL | `grp_id` INTEGER DEFAULT -1 | `grp_name` VARCHAR(96) DEFAULT NULL | `client_ip` VARCHAR(16) DEFAULT NULL | `client_mac` VARCHAR(20) DEFAULT NULL | `rc_id` INTEGER DEFAULT 0 | `rc_name` VARCHAR(96) NOT NULL | `rc_type` INTEGER DEFAULT 0 | `svr_id` INTEGER DEFAULT 0 | `svr_name` VARCHAR(96) NOT NULL | `svr_grp_name` VARCHAR(96) DEFAULT NULL | `app_start_time` INTEGER DEFAULT 0 | `app_exit_time` INTEGER DEFAULT 0 | `app_used_time` INTEGER DEFAULT 0 | `app_id` INTEGER DEFAULT 0 | `flag` INTEGER DEFAULT 0

### 表 `session_info`
> 记录数 0 | 列(13)：`id` INTEGER | `user_id` INTEGER DEFAULT 0 | `user_name` VARCHAR(96) NOT NULL | `grp_id` - DEFAULT -1 | `group_name` VARCHAR(96) DEFAULT NULL | `login_time` INTEGER DEFAULT 0 | `logout_time` INTEGER DEFAULT 0 | `client_dev_type` INTEGER DEFAULT 0 | `client_ip` VARCHAR(16) DEFAULT NULL | `client_sn` VARCHAR(16) DEFAULT NULL | `mac` VARCHAR(20) DEFAULT NULL | `flag` INTEGER DEFAULT 0 | `check_session_is_online` INTEGER DEFAULT 1

### 表 `user_info`
> 记录数 0 | 列(4)：`id` INTEGER | `max_users` INTEGER NOT NULL | `online_users` INTEGER NOT NULL | `time` INTEGER NOT NULL

## 16. dfwmgrd/dfwmgrd_server.sq3

**完整路径**：`/sf/data/dfwmgrd/dfwmgrd_server.sq3`

**表数量**：20

### 表 `dfw_domain`
> 记录数 0 | 列(13)：`id` integer | `cluster_id` text | `target_id` text | `target_type` integer | `domain_id` text | `domain_id_in_cluster` text | `name` text | `created_at` datetime | `updated_at` datetime | `uuid` text | `enable_bypass` integer DEFAULT 0 | `active` int | `vtp_id` int

### 表 `dfw_ip_group`
> 记录数 0 | 列(10)：`id` integer | `uuid` text | `domain_id` text | `resource_id` text | `resource_id_in_cluster` text | `name` text | `description` text | `ip_range` text | `created_at` datetime | `updated_at` datetime

### 表 `dfw_lock`
> 记录数 0 | 列(3)：`name` text | `lock_id` text | `lock_at` datetime

### 表 `dfw_obj_aggregate_relation`
> 记录数 0 | 列(4)：`aggregate_id` integer | `obj_id` integer | `obj_name` text | `auth_server_id` integer DEFAULT -1

### 表 `dfw_obj_aggregation`
> 记录数 0 | 列(3)：`id` integer | `uuid` VARCHAR(36) | `group_type` integer

### 表 `dfw_policy`
> 记录数 0 | 列(10)：`id` text | `domain_id` text | `name` text | `priority` integer | `resource_id` text | `resource_id_in_cluster` text | `type` text | `state` integer DEFAULT 0 | `created_at` datetime | `updated_at` datetime

### 表 `dfw_rule`
> 记录数 0 | 列(15)：`id` text | `name` text | `policy_id` text | `resource_id` text | `resource_id_in_cluster` text | `type` text | `src_type` integer | `dst_type` integer | `action` integer | `enable` integer | `priority` integer | `description` text | `state` integer DEFAULT 0 | `created_at` datetime | `updated_at` datetime

### 表 `dfw_rule_relation`
> 记录数 0 | 列(7)：`id` text | `rule_id` text | `type` text | `object_id` integer | `object_type` integer | `created_at` datetime | `updated_at` datetime

### 表 `dfw_rule_service_relation`
> 记录数 0 | 列(5)：`id` text | `rule_id` text | `service_id` text | `created_at` datetime | `updated_at` datetime

### 表 `dfw_service`
> 记录数 0 | 列(10)：`id` text | `name` text | `group_id` text | `group_name` text | `resource_id` text | `resource_id_in_cluster` text | `domain_id` text | `type` integer | `created_at` datetime | `updated_at` datetime

### 表 `dfw_service_rule`
> 记录数 0 | 列(7)：`id` integer | `service_id` text | `protocol` integer | `src_port_range` text | `dst_port_range` text | `icmp_code` integer | `icmp_type` integer

### 表 `dfw_target`
> 记录数 0 | 列(6)：`az_id` text | `connect_domain_id` text | `cluster_id` text | `scp_cluster_id` text | `created_at` datetime | `updated_at` datetime

### 表 `dfw_tmp_ip_range`
> 记录数 0 | 列(5)：`id` integer | `uuid` text | `ip_range` text | `created_at` datetime | `updated_at` datetime

### 表 `dfw_tmp_vm_group`
> 记录数 0 | 列(5)：`id` integer | `uuid` text | `vm_ids` text | `created_at` datetime | `updated_at` datetime

### 表 `dfw_vm_group`
> 记录数 0 | 列(7)：`id` text | `domain_id` text | `group_id` integer | `group_type` integer | `resource_id` text | `created_at` datetime | `updated_at` datetime

### 表 `dfw_vm_group_ext`
> 记录数 0 | 列(6)：`id` text | `domain_id` text | `name` text | `resource_id` text | `created_at` datetime | `updated_at` datetime

### 表 `dfw_vm_group_snap`
> 记录数 0 | 列(4)：`id` INTEGER | `resource_id` VARCHAR(36) NOT NULL | `vtp_id` integer | `vtp_vm_id` VARCHAR(36)

### 表 `dfw_warnings`
> 记录数 0 | 列(4)：`id` INTEGER | `obj_id` VARCHAR(36) | `obj_type` INTEGER | `warning_type` INTEGER

### 表 `user_affected_refer_rules`
> 记录数 0 | 列(5)：`id` integer | `user_name` text | `refer_rule_ids` text | `created_at` datetime | `updated_at` datetime

### 表 `vm_affected_refer_rules`
> 记录数 0 | 列(5)：`id` integer | `vmid` integer | `refer_rule_ids` text | `created_at` datetime | `updated_at` datetime

## 17. dfwmgrd/dfwmgrd.sq3

**完整路径**：`/sf/data/dfwmgrd/dfwmgrd.sq3`

**表数量**：20

### 表 `dfw_domain`
> 记录数 0 | 列(13)：`id` integer | `cluster_id` text | `target_id` text | `target_type` integer | `domain_id` text | `domain_id_in_cluster` text | `name` text | `created_at` datetime | `updated_at` datetime | `uuid` text | `enable_bypass` integer DEFAULT 0 | `active` int | `vtp_id` int

### 表 `dfw_ip_group`
> 记录数 0 | 列(10)：`id` integer | `uuid` text | `domain_id` text | `resource_id` text | `resource_id_in_cluster` text | `name` text | `description` text | `ip_range` text | `created_at` datetime | `updated_at` datetime

### 表 `dfw_lock`
> 记录数 0 | 列(3)：`name` text | `lock_id` text | `lock_at` datetime

### 表 `dfw_obj_aggregate_relation`
> 记录数 0 | 列(4)：`aggregate_id` integer | `obj_id` integer | `obj_name` text | `auth_server_id` integer DEFAULT -1

### 表 `dfw_obj_aggregation`
> 记录数 0 | 列(3)：`id` integer | `uuid` VARCHAR(36) | `group_type` integer

### 表 `dfw_policy`
> 记录数 0 | 列(10)：`id` text | `domain_id` text | `name` text | `priority` integer | `resource_id` text | `resource_id_in_cluster` text | `type` text | `state` integer DEFAULT 0 | `created_at` datetime | `updated_at` datetime

### 表 `dfw_rule`
> 记录数 0 | 列(15)：`id` text | `name` text | `policy_id` text | `resource_id` text | `resource_id_in_cluster` text | `type` text | `src_type` integer | `dst_type` integer | `action` integer | `enable` integer | `priority` integer | `description` text | `state` integer DEFAULT 0 | `created_at` datetime | `updated_at` datetime

### 表 `dfw_rule_relation`
> 记录数 0 | 列(7)：`id` text | `rule_id` text | `type` text | `object_id` integer | `object_type` integer | `created_at` datetime | `updated_at` datetime

### 表 `dfw_rule_service_relation`
> 记录数 0 | 列(5)：`id` text | `rule_id` text | `service_id` text | `created_at` datetime | `updated_at` datetime

### 表 `dfw_service`
> 记录数 0 | 列(10)：`id` text | `name` text | `group_id` text | `group_name` text | `resource_id` text | `resource_id_in_cluster` text | `domain_id` text | `type` integer | `created_at` datetime | `updated_at` datetime

### 表 `dfw_service_rule`
> 记录数 0 | 列(7)：`id` integer | `service_id` text | `protocol` integer | `src_port_range` text | `dst_port_range` text | `icmp_code` integer | `icmp_type` integer

### 表 `dfw_target`
> 记录数 0 | 列(6)：`az_id` text | `connect_domain_id` text | `cluster_id` text | `scp_cluster_id` text | `created_at` datetime | `updated_at` datetime

### 表 `dfw_tmp_ip_range`
> 记录数 0 | 列(5)：`id` integer | `uuid` text | `ip_range` text | `created_at` datetime | `updated_at` datetime

### 表 `dfw_tmp_vm_group`
> 记录数 0 | 列(5)：`id` integer | `uuid` text | `vm_ids` text | `created_at` datetime | `updated_at` datetime

### 表 `dfw_vm_group`
> 记录数 0 | 列(7)：`id` text | `domain_id` text | `group_id` integer | `group_type` integer | `resource_id` text | `created_at` datetime | `updated_at` datetime

### 表 `dfw_vm_group_ext`
> 记录数 0 | 列(6)：`id` text | `domain_id` text | `name` text | `resource_id` text | `created_at` datetime | `updated_at` datetime

### 表 `dfw_vm_group_snap`
> 记录数 0 | 列(4)：`id` INTEGER | `resource_id` VARCHAR(36) NOT NULL | `vtp_id` integer | `vtp_vm_id` VARCHAR(36)

### 表 `dfw_warnings`
> 记录数 0 | 列(4)：`id` INTEGER | `obj_id` VARCHAR(36) | `obj_type` INTEGER | `warning_type` INTEGER

### 表 `user_affected_refer_rules`
> 记录数 0 | 列(5)：`id` integer | `user_name` text | `refer_rule_ids` text | `created_at` datetime | `updated_at` datetime

### 表 `vm_affected_refer_rules`
> 记录数 0 | 列(5)：`id` integer | `vmid` integer | `refer_rule_ids` text | `created_at` datetime | `updated_at` datetime

## 18. license_ng/license.sq3

**完整路径**：`/sf/data/license_ng/license.sq3`

**表数量**：2

### 表 `history_license`
> 记录数 0 | 列(7)：`license_source` integer | `activated_time` integer | `activate_status_code` integer | `use_time` integer | `grace_period_reason` text | `grace_period_use_time` integer | `license_no` text

### 表 `license`
> 记录数 1 | 列(18)：`id` text | `status` integer | `activate_mode` integer | `license_source` integer | `activate_time` integer | `deadline` text | `license_file` text | `license_no` text | `fingers` text | `bind_device_id_list` text | `use_time` integer | `remainder` integer | `grace_period_reason` text | `grace_period_use_time` integer | `grace_period_remain_days` integer | `grace_period_last_update_time` integer | `extends` text | `update_timestamp` integer

## 19. taskd/taskd.sq3

**完整路径**：`/sf/data/taskd/taskd.sq3`

**表数量**：1

### 表 `task`
> 记录数 0 | 列(25)：`id` integer | `uuid` varchar(64) NOT NULL | `name` varchar(64) NOT NULL | `metadata` text | `progress_status` text | `progress_data` text | `progress_percentage` int | `result` text | `state` int | `label` varchar(256) | `service` varchar(256) | `node_flag` varchar(256) | `ret_code` int | `err_msg` text | `err_detail` text | `max_run_seconds` int | `create_time` timestamp | `start_time` timestamp | `update_time` timestamp | `finish_time` timestamp | `cancelable` bool | `displayable` bool | `object_name` varchar(512) | `user_name` varchar(64) | `description` text

## 20. tplmgrd/vdi_tpl.sq3

**完整路径**：`/sf/data/tplmgrd/vdi_tpl.sq3`

**表数量**：5

### 表 `tpl_detail`
> 记录数 0 | 列(8)：`id` integer | `vtp_id` bigint | `tpl_id` text | `vm_id` text | `config` text | `disk` text | `net` text | `update_time` datetime

### 表 `tpl_grp`
> 记录数 2 | 列(5)：`id` integer | `pgrpid` integer | `name` text | `note` text | `readonly` integer

### 表 `tpl_mgr`
> 记录数 0 | 列(23)：`id` integer | `tpl_id` text | `vtp_id` bigint | `group_id` integer | `vm_id` text | `tpl_name` text | `ver_id` integer | `os_type` text | `run_state` text | `ip` text | `ipv6` text | `cpu` integer | `cpu_arch` text | `memory` integer | `disk` integer | `cpu_rate` real | `memory_rate` real | `disk_rate` real | `op_state` integer | `op_token` text | `op_expire_time` datetime | `meet_constrain` bool DEFAULT `0` | `vgpu_flag` bool DEFAULT `0`

### 表 `tpl_version_mgr`
> 记录数 0 | 列(7)：`id` integer | `tpl_id` text | `ver_id` integer | `image_id` text | `image_size` integer | `description` text | `create_time` datetime

### 表 `version_id_mgr`
> 记录数 0 | 列(3)：`id` integer | `tpl_id` text | `max_ver_id` integer

## 21. vdagentd/printer_config.sq3

**完整路径**：`/sf/data/vdagentd/printer_config.sq3`

**表数量**：6

### 表 `printer_application_object_mapping`
> 记录数 0 | 列(5)：`id` INTEGER | `printer_policy_id` INTEGER | `object_type` INTEGER | `object_bind_tcinfo_hardsn` VARCHAR (64) | `object_bind_ip` INTEGER

### 表 `printer_config`
> 记录数 0 | 列(12)：`id` INTEGER | `config_name` VARCHAR (128) NOT NULL | `printer_model` VARCHAR (256) NOT NULL | `printer_type` INTEGER NOT NULL | `upload_time` INTEGER NOT NULL | `printer_name` VARCHAR (256) NOT NULL | `printer_ip` VARCHAR (32) | `share_name` VARCHAR (128) | `config_data` BLOB NOT NULL | `config_len` - NOT NULL DEFAULT 0 | `net_printer_data` VARCHAR(512) DEFAULT '' | `net_printer_data_len` integer DEFAULT 0

### 表 `printer_config_object_mapping`
> 记录数 0 | 列(4)：`id` INTEGER | `printer_policy_id` INTEGER | `printer_config_id` INTEGER | `is_default` INTEGER DEFAULT 0

### 表 `printer_group`
> 记录数 2 | 列(4)：`id` INTEGER | `name` VARCHAR (96) | `note` VARCHAR (96) | `pgrpid` INTEGER

### 表 `printer_policy`
> 记录数 0 | 列(5)：`id` INTEGER | `enable` INTEGER | `name` VARCHAR (96) | `note` VARCHAR (96) | `printer_group_id` INTEGER

### 表 `special_printer_config`
> 记录数 2 | 列(5)：`id` INTEGER | `config_name` VARCHAR (220) NOT NULL | `printer_model` VARCHAR (256) NOT NULL | `printer_path` VARCHAR (256) NOT NULL | `printer_description` VARCHAR (256) DEFAULT NULL

