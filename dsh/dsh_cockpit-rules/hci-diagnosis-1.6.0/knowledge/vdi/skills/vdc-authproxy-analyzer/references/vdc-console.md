# §7.8 vdc-authproxy — VDC 平台侧知识

**本业务是 VDC 平台侧业务，与终端品牌/形态无关。** 终端只负责用浏览器打开控制台并发请求，
**不做任何业务判定**；排障证据全在 VDC 侧。

## 一、平台侧实现流程

**两条业务都是「VDC 只做接口对接，干活的是对方服务」**：CAS 由 `mod_twf` 转 nodejs `cas_auth.js` **解析登录页表单并模拟提交**；短信由 VDC **按模板组装 HTTP 请求**发给短信平台。**所以取证顺序恒定：判连通 → 抓包 → 用 postman/浏览器验对方接口 → 对比两侧差异**。

```
CAS：user@VDC登录页 -> mod_twf -> nodejs(cas_auth.js)
  -> GET CASLoginURL（解析登录表单）-> 填入凭据模拟提交
  -> 取 ticket -> CASValidateURL 校验 -> 字段映射（用户组/描述）
SMS：vdc::短信模板($$MOBILE_NUM$$ 等) -> HTTP(S) 请求（content-type）-> 短信服务器
失败表现：SMS_SP connect to gw failed（不通/DNS/LAN 口绑定）
```

## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `mod_twf` | vdc | VDC 认证模块日志 | **认证请求转发到 nodejs** |
| `node_auth_psw(cas_auth.js)` | /usr/lib/node_modules/ | nodejs 日志 | **CAS 登录页解析、模拟提交、ticket 校验** |
| `smssp` | vdc | 系统日志 `[SMS_SP]` | **短信发送代理，绑定网口可配** |
| `tcpdump` | vdc 工具 | - | **抓 VDC 发出的请求，与对方侧对比** |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| 系统日志 | [SMS_SP] connect to gw failed | **VDC 连不上短信服务器**（网络/DNS/绑定网口） |
| tcpdump | 目的端口 80/443 | **556 之前 https 可能错用 80 端口** |
| nodejs 日志 | cas / ticket / form | CAS 登录页解析与 ticket 校验过程 |
| VDC 认证日志 | 第三方认证 / CAS | 是否走到 CAS 分支（本地用户是否勾选第三方认证） |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| [SMS_SP] connect to gw failed | 连不上短信服务器 | ① ping/wget；② 域名配 host；③ 集群下改 sms_clusterd.conf 绑定 WAN 口 |
| CAS 登录失败但密码正确 | 先查四道门槛（登录页/验证码/密码加密/第三方认证） | 逐条排除；不满足即不支持 |
| CAS https 访问不了（556 之前） | **https 错用 80 端口** | 抓包确认后转研发修复 |
| 短信 content-type 不匹配 | 556 起可配置；556 以下需出包 | 以 postman 调通的请求头为准设置 content-type |
| 短信 sign 需多参数拼接 MD5 | **不支持**（仅单参数 MD5） | 转研发出包 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| CAS 3.1 | VDC 发送 CAS 认证请求端口与实际不符 | 556 之前版本 https 请求错用 80 默认端口 | 抓包确认后联系研发解决 |
| SMS 3.1 | 无法发送短信 | 短信接口请求头 content-type 限制 | 556 版本起可配置 content-type；556 以下出包 |
| SMS 3.2 | 短信接口需对多个参数计算 MD5（sign） | VDC 仅支持单参数 MD5 | 转研发出包 |
| SMS 3.3 | 配置短信服务器后 VDC 未对外发送数据（connect to gw failed） | 地址不通 / DNS 解析 / 集群 smssp 绑 LAN 口集群 IP | ping/wget、配 host、改 sms_clusterd.conf 绑定 WAN 口集群 IP 网口 |
| 13375 | 【aDesk】VDC对接radius认证服务器登录提示动态令牌密码错误 | 客户环境有限制分发器访问radius导致 | 调整内网策略后可以正常认证通过访问 |
| 11894 | 【aDesk】短信认证收不到验证码 | 运营商识别短信内容误拦截导致短信无法接收 | 短信模板里面的user删除后测试短信 |
| 31914 | 【aDesk】【aSpace】VDC对接aSpace时报错提示[当前设备已被其他aSpace纳管] | VDC上残留了之前对接aSpace的数据 | 进入VDC后台执行： sqlite3 /sf/data/db/sqlite3/aksk.sq3 "delete from aksk_info;" sqlite3 /sf/mfs/data/db/sqlite3/aksk.sq3 "delete from aksk_info;" sqlite3 /sf/data/db/s |
| 13894 | 【aDesk】第三方认证登录提示用户名密码错误 | 前端说明错误，误导客户和排查人员，导致配置错误 | 将配置文档中的$$ENCODE_BASE64: PASSWORD$$配置为$$ENCODE_BASE64: PSW$$ |
| 11994 | 【aDesk】VDC短信认证发送短信失败 | 需要配置SOAPAction自定义请求头部才能正常发送短信 | 由于VDC不像AC可以界面直接配置SoapAction也不像ssl可以直接调用隐藏配置页面，只能后台修改数据库。 举例：http://openmas.chinamobile.com/sms/ISms/SendMessage3 为SOAPAction的链接 对应配置方案： 1、qdbconf/etc/db/sysconf |
| 36199 | 【aDesk】开启防中间人攻击并且不开启图形验证码，PC客户端登录报中间人攻击 | 开启防中间人攻击并且不开启图形验证码，PC客户端登录误报中间人攻击 | 方案1：认证管理中开启图形验证码 方案2：终端管理中关闭防中间人攻击 |

## 六、排障步骤（平台侧）

1. CAS：确认第三方认证地址（CAS 登录页与校验地址）正确且可访问；预期：浏览器能打开登录页、`curl -I <地址>` 返回 200。
2. CAS：确认登录不需验证码、请求中密码未加密、已导入用户已勾选第三方认证；预期：三项均满足，否则属能力边界（结论写「不支持」）。
3. CAS：在浏览器用测试账号登录 CASLoginURL 抓包，同时在 VDC 上 `tcpdump -i any -s 0 -w cas.pcap`，**对比两份包**；预期：请求字段与对方要求一致。
4. CAS：抓包看 https 请求目的端口；预期为 443，若打到 80 则命中「低级版本错用默认端口」。
5. 短信：读接口文档，判断是否落在能力边界内（仅单参数 MD5、无 base64）；预期：在边界内才继续。
6. 短信：**先用 postman 调通**，再把参数逐个换成模板变量填入请求模板；预期：postman 直连成功，且模板参数名与真实参数一致（手机号为 `mobilephone`）。
7. 短信：`ping`/`wget` 测短信服务器；域名形式先配 host 再测；预期：可连通且域名解析正确。
8. 短信：集群且 `grep -i "connect to gw failed" <sms 日志>` 命中时，改 `sms_clusterd.conf` 绑定 WAN 口集群 IP 网口；预期：该行不再每 3 秒出现。
9. 以上无法定位 → 转研发，采集证据：**导出黑匣子日志**（日志中心 -> 平台日志 -> 服务日志）并附 postman 参数与 `cas.pcap`。

## 七、平台侧专有坑

- **验证码/密码加密/多参数 MD5 是「不支持」，不是故障**。
- **已导入用户必须单独勾选第三方认证**。
- **CAS 必须从 VDC 登录页提交**，客户页面跳转 VDC 不支持。
- **短信模板要先 postman 调通再填 `$$xxx$$`**。
- **`connect to gw failed` 别忘了集群 smssp 绑 LAN 口这一条**——后台能通不代表 smssp 能通。

