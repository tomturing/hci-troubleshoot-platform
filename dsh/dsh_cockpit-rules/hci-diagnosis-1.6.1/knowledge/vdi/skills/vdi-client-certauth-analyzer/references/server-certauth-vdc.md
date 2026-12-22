# §1.3 client-certauth — VDC 中心管理器（`vdc`）服务端知识

## 一、服务端在链路中的角色

Apache mod_ssl 做证书链校验，login_cert servlet 做 CA 绑定与身份提取，mod_twf_cluster 签发 twfid。

## 二、相关进程

| 进程 | 代码目录 | 日志文件 |
|---|---|---|
| `httpd/apache` | vdc/apache | apache error_log / ssl 日志 |
| `mod_twf_cluster` | vdc/mod_twf | mod_twf_cluster 日志 |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `/por/login_cert.csp` | 证书认证，校验 CA 绑定并签发 twfid |

## 四、平台侧配置（排查时要核对的项）

- 证书认证是否启用、绑定的 CA 是否与终端证书签发 CA 一致
- VDC 是否信任该证书链（中间/根 CA 是否导入）
- 证书主体（CN/UPN）到用户的映射规则

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| apache error_log | SSL_CERT_ERR_NUM / verify | 证书链校验失败原因 |
| auth servlet 日志 | login_cert / SVPN_CA_ID | 证书认证与 CA 绑定 |



## 六、排障要点

- 看 Apache SSL 的 `SSL_CERT_ERR_NUM`：非 0 即链问题（缺中间/根 CA、过期）。
- 核对证书 CA 与 VDC 配置的 CA 是否一致。
- 核对证书主体能否映射到有效用户。

## 七、平台分诊历史案例（`vdc平台`/`vmp平台`/`hci平台` 提单）

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2025112501657 | CSA证书请求问题 | 1、aspace证书问题。详细：CSA/aspace 证书用于组件间HTTPS/TLS通信（网关ngwaf、客户端接入通道等）的证书信任，证书缺失、过期或导入不完整会导致证书请求校验失败而影响接入 | 1、已保障证书导入完成。详细: 保障公钥/私钥/CA证书链完整导入并对齐信任，导入后重启相关Web/网关服务并验证证书请求与接入恢复正常 |
| 10991 | 【aDesk】虚拟机访问网页提示证书无效 | 根证书异常丢失 | 从正常的虚拟机上导出证书并导入到异常的虚拟机上 |
| 11905 | 【aDesk】证书告警导致谷歌里浏览器无法正常使用电话系统 | 根证书没有正常导入导致证书无效，登录失败 | 在厂商无法提供根证书的情况下，从正常的物理机环境导入根证书使用 |
| Q2025081501747 | 国密浏览器，访问VDC有告警 | 1、1、openssl_gm req -config /sf/etc/sangfor/ssl/openssl_gm.cnf -new -subj '/C=CN/ST=guangdong/L=shenzhen/O=sangfor/CN=vdi' -key /sf/etc/sangfor/ssl/cert/gm_sign.… | 1、1、openssl_gm req -config /sf/etc/sangfor/ssl/openssl_gm.cnf -new -subj '/C=CN/ST=guangdong/L=shenzhen/O=sangfor/CN=vdi' -key /sf/etc/sangfor/ssl/cert/gm_sign.… |

