# client-certauth（§1.3）业务知识

终端以客户端证书 / USB Key / 智能卡向 VDC 完成证书链校验与 CA 绑定认证

## 一、业务链路

```
-> 终端获取凭据（本地证书库 / USB Key / HID / 预置证书 / 预导入钥匙串）
-> 终端以证书私钥签名，向 VDC 提交证书认证请求
-> vdc::httpd(mod_ssl) 校验证书链，把 SSL_CERT_ERR_NUM 传给 servlet
-> vdc::mod_twf_cluster(login_cert servlet) 校验证书与 CA 绑定，签发 twfid
-> 终端保存登录态（此后与用户名认证同链路，见 §1.2）
```

## 二、各端实现差异（先看这张表，再读对应端文档）

各端实现名与绘制方式不同，按 `terminal_type` 只读本端那一行对应的端文档。

| 终端 | 本端实现要点 |
|---|---|
| Windows 客户端 | `AuthCertDlg` + `SangforCore/Auth` 证书分支；三来源（本地证书库/USB Key `AuthUsbKeyDlg`/HID `AuthHIDDlg`）；提权依赖 `SangforPromote.exe` |
| macOS 客户端 | **预导入模式**：`CSMonitor` 先把证书导入系统钥匙串，认证时 `CSAgent` 用已导入证书 |
| Linux 客户端 | 读本地证书存储（NSS/openssl，`~/.pki/nssdb` 或指定 PEM）；**无 timequery 校时覆盖** |
| Debian 瘦终端 | 与用户名认证共用 `login_auth.csp` 的 `CurAuth`，**无独立证书进程，日志无证书链细节** |
| Android4 瘦终端 | **无独立 X509 分支**，走 `UsbKeyAuth`（U 盾/Key）与 VDC 下发方式；日志无证书链细节 |
| Android8 瘦终端 | 证书多为镜像预置或 VDC 下发；**刷机/恢复出厂会丢证书**，过期特征是大面积 |


**证书“从哪来”是本业务的分水岭**：
- windows：`AuthCertDlg` / `AuthUsbKeyDlg` / `AuthHIDDlg` 三来源；**提权（SangforPromote）失败会让证书功能静默不可用**。
- mac：**预导入模式**——证书由 `CSMonitor` 先导入系统钥匙串（`import cert result`），认证失败先看导入是否成功。
- linux：读本地 NSS/openssl 证书；**无 timequery 校时覆盖，时间偏差不会自动纠正**。
- debian：与用户名认证共用 `CurAuth`，**没有独立证书进程，日志看不到证书链细节**。
- android4：**无独立 X509 分支**，走 `UsbKeyAuth`；日志无证书链细节。
- android8：证书多为镜像预置，**刷机/恢复出厂会丢**，过期特征是大面积。


## 三、公共阶段、日志锚点与失败断点

### 凭据获取

各端凭据来源不同：本地证书库、USB Key/HID、系统钥匙串预导入、镜像预置。凭据没拿到时，后续全部链路都无从谈起。

日志锚点：
  - `AuthCertDlg`
  - `AuthUsbKeyDlg`
  - `AuthHIDDlg`
  - `import cert result`
  - `UsbKeyAuth`
  - `nssdb`

失败断点：
  - 证书库为空
  - USB Key 未识别
  - 证书未预导入
  - 提权失败

### 证书链校验（mod_ssl）

证书链校验发生在 Apache SSL 层，结果经 SSL_CERT_ERR_NUM 传给 servlet，非 0 即链问题。

日志锚点：
  - `SSL_CERT_ERR_NUM`
  - `certificate verify`
  - `unknown ca`
  - `certificate expired`

失败断点：
  - 证书链不受信
  - 证书过期 / 未生效

### CA 绑定与身份

servlet 校验证书 CA_ID 与客户端绑定，通过后提取证书主体映射到用户。

日志锚点：
  - `SVPN_CA_ID`
  - `client bind`
  - `SSL_CLIENT_INFO`
  - `CERT_USERNAME`

失败断点：
  - CA_ID 不匹配
  - 客户端绑定失败
  - 身份提取为空

### 签发 twfid

证书认证通过后与用户名认证同链路；此段失败应转 §1.2。

日志锚点：
  - `LOGIN_SUCCESS`
  - `twfid`

失败断点：
  - 证书通过但 twfid 未下发（转 §1.2/§1.5）


## 四、常见误判

- 把“证书列表为空”当成 VDC 拒绝：实际是本机证书库 / Key 驱动 / 预导入失败。
- 把 CA 不匹配与证书链不受信混为一谈：前者是 CA_ID 绑定，后者是 mod_ssl 链校验。
- 在 debian/android4 上找证书链细节：这两端日志本就看不到（共用 CurAuth / UsbKeyAuth）。
- linux 时间偏差按 windows 习惯等自动纠正：linux 没有 timequery 校时覆盖。
- **把"访问 VDC 失败/证书校验请求发不出去"全归因证书或服务端**：部分 PC 客户端用 libcurl 发 https/http 请求，会**默认读取进程环境变量里的 `https_proxy`/`http_proxy`/`HTTPS_PROXY`/`HTTP_PROXY`/`ALL_PROXY`**，代理不可达或指向错误地址会导致客户端访问 VDC 失败，表现为认证/证书流程超时失败。务必先查客户端进程的环境变量是否有代理（Linux：`cat /proc/<PID>/environ | tr '\0' '\n' | grep -i proxy`；Windows：procexp 选中进程 → Properties → Environment 选项卡），有则清理/改正后重试。


## 五、待确认项

- OCSP/CRL 独立吊销校验调用点未在源码定位；怀疑吊销问题时先看 `SSL_CERT_ERR_NUM`。
- android4 是否存在独立 X509 分支未逐行核实（源文档标 [INFER]）。


