# client-guestauth（§3.13B / §3.28（索引 #48））业务知识

VDC 下发终端认证策略后，瘦终端用硬件标识代替用户名密码完成认证并换回 TWFID

## 一、业务链路

```
-> VDC::mod_twf 经 por/conf.csp 下发 TC 配置
-> 终端置系统属性（android4：service.tc.auth_guest_flag = 1）
-> AuthActivity 读属性，把默认认证方式强制改为 AUTH_GUEST
-> GuestAuth 请求 /por/login_client.csp（带硬件标识 + auth_key）
-> vdc::auth_client_servlet 按硬件标识认身份并回 TWFID
```

## 二、各端实现差异（先看这张表，再读对应端文档）

各端实现名与绘制方式不同，按 `terminal_type` 只读本端那一行对应的端文档。

| 终端 | 本端实现要点 |
|---|---|
| Android4 瘦终端 | （见该端文档） |
| Android8 瘦终端 | （见该端文档） |


**两端清晰度差别很大，结论强度要区分**：
- android4：实现最完整——`vdc::mod_twf` 经 `por/conf.csp` 下发 TC 配置置系统属性 `service.tc.auth_guest_flag = 1`，`AuthActivity` 构造时读取并强制 `mInitialAuth = AUTH_GUEST`（=10）、`mAuthWinType = AUTH_WIN_TYPE_GUEST`，`GuestAuth` 用 `sn_num`/`dev_sn` + 加密 `auth_key` 换 `TWFID`。**`dev_sn` 来自 ROM，只有整机镜像才能拿到可靠值**。`HwSupportService` 起来是硬件标识可用的前提。
- android8：源文档描述较简，只有“`TCAgent` 采集终端身份（hardsn/证书/硬件指纹）→ `vdc::auth_client_servlet` 校验”，**缺少属性开关、认证方式顶替等细节**；排障只能落到“换硬件会改变指纹导致被拒”这一类通用判据。


## 三、公共阶段、日志锚点与失败断点

### 策略下发

终端认证的开关是 VDC 下发的系统属性；属性为空/0 = 没生效，此时终端走默认认证。

日志锚点：
  - `conf.csp`
  - `service.tc.auth_guest_flag`
  - `mod_twf`
  - `PROP_KEY_GUEST_AUTH_FLAG`

失败断点：
  - VDC 未下发策略
  - 属性未写入（getprop 为空或 0）

### 认证方式顶替

终端认证是顶替默认认证方式，不是额外的登录步骤；判据是 mInitialAuth/mAuthWinType。

日志锚点：
  - `AuthActivity`
  - `mInitialAuth`
  - `AUTH_GUEST`
  - `mAuthWinType`
  - `AUTH_WIN_TYPE_GUEST`

失败断点：
  - AuthActivity 未读到属性
  - mInitialAuth 仍为默认值

### 硬件标识采集与提交

GuestAuth 用硬件标识 + auth_key 请求 /por/login_client.csp；标识来自 ROM。

日志锚点：
  - `HwSupportService`
  - `GuestAuth`
  - `dev_sn`
  - `sn_num`
  - `auth_key`
  - `login_client.csp`

失败断点：
  - HwSupportService 未起
  - dev_sn 取不到
  - 硬件标识重复

### 服务端认身份

vdc::auth_client_servlet 按硬件标识认身份并回 TWFID；标识重复就会所有人同一个账号。

日志锚点：
  - `auth_client_servlet`
  - `TWFID`
  - `设备清单`

失败断点：
  - 终端未注册
  - 标识重复导致认成同一身份


## 四、常见误判

- 把终端认证当独立登录流程查：**它是顶替默认认证方式**，入口是属性有没有下发。
- 终端认证“所有人同一账号”去查客户端：**根因在 VDC 侧 dev_sn 配成固定值或镜像克隆未重置**。
- 把 `ContextImpl` WARN 当故障：android4 该告警是非故障噪声。
- 用 android4 的属性开关判据查 android8：**android8 源文档无该细节**。
- 在 debian/iphone/aphone 上承诺本端支持：索引 #48 明确不在支持面。


## 五、待确认项

- android8 终端认证细节不足（无属性开关/认证方式顶替描述），需真实包复核。
- android4 双网切换后的会话恢复与终端认证的耦合关系未逐行核实（源文档标注 [待确认]）。


