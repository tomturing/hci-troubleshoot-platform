# §6.5 agent-setip — VDC 配置下发与状态回显（vmmgrd）（`vdc`）服务端知识

## 一、服务端在链路中的角色

`vmmgrd` 负责**下发虚拟机的 IP 配置**（路径①），并**发起 `VD_AGENT_GUEST_ADDRESS` 请求**、**在其资源列表里回显虚拟机 IP/MAC**（路径②）。**「VDC 显示旧 IP」往往是 VDC 侧没重新请求**——本模型**不主动上报**。

## 二、相关进程

| 进程 | 代码目录 | 日志文件 |
|---|---|---|
| `vmmgrd` | vdc | VDC 日志族 |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `虚拟机 IP 配置` | 静态 IP/掩码/网关/DNS/计算机名 |
| `VD_AGENT_GUEST_ADDRESS 发起` | 请求虚拟机 IP/MAC |

## 四、平台侧配置（排查时要核对的项）

- 虚拟机静态 IP 配置是否填写并保存
- 资源列表刷新策略（周期请求/事件触发）

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| VDC 日志族 | ip config / VD_AGENT_GUEST_ADDRESS | 配置下发与请求发起 |
| vdagent.log | recv agent exception report reply msg from vdc | 通道活 |
| vdagent.log | AGENT_CHECK_RESULT_OK | 自检通过 |
| 开机早期日志 | SfSysPrep / SetIpAddress | 路径①生效记录（windows 虚拟机） |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `CGI_PASSWORD_INVAILD` | -1 | 密码错 |
| `CGI_USER_NOT_FOUND` | -2 | 账号不存在 |
| `CGI_READ_CONF` | -3 | 配置文件读不到 |
| `CGI_BRUTE_FORCE` | -4 | 暴力破解锁定 |
| `CGI_LOGIN_IP_FORBIDEEN` | -5 | 来源 IP 被禁 |
| `CGI_USER_DISABLED` | -6 | 账号禁用 |
| `CGI_PASSWORD_EXPIRED` | -7 | 密码过期 |
| `CGI_LOGIN_TIME_FORBIDEEN` | -8 | 禁止登录时段 |
| `CGI_GET_ROLE_FAILED` | -9 | 取角色失败 |
| `CGI_USER_NO_PERMISSION` | -10 | 无权限 |
| `CGI_INVALID_USER` | -11 | 非法用户 |
| `CGI_NOT_PASS_UKEY_AUTH` | -12 | 未通过 UKey |
| `CGI_UKEY_EJECT_LOGOUT_DISABLE` | -13 | 不允许拔 Key 退出 |
| `CGI_LOGIN_MAC_EMPTY` | -14 | MAC 为空 |
| `CGI_SESSION_INVALID` | -15 | 会话非法 |
| `CGI_SESSION_EMPTY` | -16 | 会话为空 |
| `is_enable_sms_server_and_code qdbm_open failed!` | `LoginMain.cpp` | 短信库打不开 |
| `sms login user %s sms function is freezed for one minute!` | `:695` | 短信冷却中 |
| `auth_reatin_redis_connect failed` | `libvdi/src/util_tci_client_auth.c`（`login_ukey.cpp` 调用） | Redis 连不上（UKey 侧） |
| `redisCommand failed, err_msg: %s` | 同上（`:65`/`:80`） | Redis 命令失败 |

### 样例日志（原样，含时间戳与 pid:tid）

```
<date> boa.login[pid]: <失败原因>
[<动作>] 成功：<虚拟机名,...>
[<动作>] 失败：<虚拟机名,...>
logtool ... "tc_startup.sh" "start up failed! client: [...]"
wakeonlan return value: <n>.
No initialization number or macs.
can't allocate socket
Can't socket option SO_BROADCAST: rc = %d, errno=%s(%d)
```


## 六、排障要点

- 先分流：问「虚拟机 IP 不对」还是「VDC 显示 IP 不对」。
- VDC 显示不对 → 查 `vdagent.log` 通道是否活；活则触发资源刷新（本模型不主动上报）。
- 虚拟机 IP 不对 → 查 VDC 静态 IP 配置、VMP 元数据、虚拟机代理（SfSysPrep / VMToolsAgentAPI）加载。
- **要看 IP 值只能抓包或在 VDC 侧看**。

## 七、平台分诊历史案例（`vdc平台`/`vmp平台`/`hci平台` 提单）

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026083101192 | 终端配置为固定 IP（固定 IP 与 DHCP 动态获取 IP 完全相同时），无法接入资源；切换为自动获取 IP（DHCP）则能正常接入资源。 | debian 瘦终端 aDesk-STD-320 在启用有线 802.1x 认证且配置为固定 IP 的场景下，802.1x（EAP）认证失败（17:01:21 EAP-FAILURE + 8021X_auth.sh LOGOFF）触发整机 `proc_reset` 重启（17:01:31 内核重新引导，17:07 二次复现）。重启后终端处于静态 IP 模式，但静态 IPv4 地址与默认路由**未自动恢复到 eth0 网卡**（black | 主推（对应历史 2026012300097 方案，机制层修复）**：修复 debian 终端网络管理逻辑，在 802.1x（wpa_supplicant）认证完成后再应用/重新下发静态 IP——网卡进入 802.1x 受控 state 时延迟静态地址与路由配置，等 EAP 成功后再 bind IP 并重建默认路由；在网卡驱动重载/整机重启后，对静态模式增加自动 `ifup eth0 --force；排查触发源（触发层）**：核实 17: |
| Q2025022700670 | 桌面云纳管工作站网卡识别有问题，无法远程，需要协助【在现场】 | 1、电脑有两张网卡，两个网卡都配置了默认网关，导致冲突 | 1、去掉一条默认路由 |
| Q2024082900231 | 用户接入提示资源初始化失败需要协助处理当前测试几个用户反馈都有异常 | VDC上配置了多个外网映射地址，将异常的地址删除后解决 | VDC上配置了多个外网映射地址，将异常的地址删除后解决 |

