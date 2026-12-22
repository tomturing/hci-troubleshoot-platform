# client-line（§1.1）业务知识

终端输入中心管理器地址后完成 DNS 解析、候选线路探测与最优线路选取，再建立到 VDC 的连接

## 一、业务链路

```
-> 终端按端实现读取线路列表（VDC config_servlet /por/config.csp 下发，或用户输入）
-> 终端按端策略探测线路（windows 并发 TCP 探测 / debian 单地址直连 / android4 TCAgent 选路）
-> vdc::mod_twf_cluster / schannel 接受接入
-> 终端记录可用线路，作为后续认证（§1.2）的 base URL
```

## 二、各端实现差异（先看这张表，再读对应端文档）

各端实现名与绘制方式不同，按 `terminal_type` 只读本端那一行对应的端文档。

| 终端 | 本端实现要点 |
|---|---|
| Windows 客户端 | 纯 TCP 并发探测：`TCPLineDetectedMain` 非阻塞 socket + select 写集合，`GetAvailableLine` 取首个可写线路 |
| macOS 客户端 | `SangforVDIClient` 启动阶段按优先级逐线路连接，`CSAgent` 承载实际连接；多网卡 `en0`/`en11` 易选错出口 |
| Linux 客户端 | 选路只在 `vdi_local_client`（`remotewebrequester`/`localwebrequester`），`vdi_client` 侧看不到 |
| Debian 瘦终端 | `adesk-agent` 的 `sess_open_ex` **只连单一 addr，无多线路择优**；看 `nerr` 分辨网络/端口 |
| Android4 瘦终端 | 选路在 **TCAgent**（`TCAgentSocket.connectToVdi` → `LineHandler` → `MultiLineHandler.peekBestLine`），不在 EasyConnect |
| Android8 瘦终端 | 选路由 TCAgent 与 EasyConnect 协同；`WiredService` 提供有线口信息，双网口易选错出口 |
| iPhone 客户端 | 有 `[Line]` 选路链，但只取单一地址、不并发探测、选错不切换 |


**这是各端差异最大的一条业务，禁止跨端套用结论**：
- windows：纯 TCP 并发探测（`TCPLineDetectedMain` + `GetAvailableLine`），日志入口固定 `[CSCM] [MLines]`，**不做 ICMP，ping 通不代表选路通过**。
- mac：`SangforVDIClient` 启动阶段按优先级逐线路连接，**多网卡 `en0`/`en11` 选错出口**是本端高频坑。
- linux：选路只在 `vdi_local_client`（`remotewebrequester`/`localwebrequester`），**`vdi_client` 侧看不到选路过程**。
- debian：`adesk-agent` 的 `sess_open_ex` **只连配置里单一 addr，无多线路择优**；失败看 `nerr`（113=不可达 / 111=端口没起），且 `Restart=always` 会让失败日志反复出现。
- android4/android8：**选路在 TCAgent，不在 EasyConnect**；纯 IP 直接跳过选路。
- iphone：有 `[Line]` 选路链但**只取单一地址、不并发探测、选错不切换**。


## 三、公共阶段、日志锚点与失败断点

### 读取线路配置

线路列表多来自 VDC `config_servlet`（`/por/config.csp`）或用户输入。纯 IP 输入在多数端直接跳过选路。

日志锚点：
  - `config.csp`
  - `general.csp`
  - `g_ulLineIP`
  - `s_vdcconf.vdcip`
  - `Set URL_HOST_VPN`

失败断点：
  - 未拿到线路列表（config_servlet 不可用）
  - 用户输入为纯 IP（跳过选路）

### 探测 / 择优

各端探测形态不同：并发 TCP 探测（windows）、逐线路连接（mac/linux）、单一地址直连（debian）、TCAgent 选路（android4/8）、取单一地址（iphone）。

日志锚点：
  - `TCPLineDetectedMain`
  - `GetAvailableLine`
  - `peekBestLine`
  - `sess_open_ex`
  - `selectLineHandlerSuccess`
  - `selectLineSuccess`

失败断点：
  - 全部候选线路超时
  - 选中了不可达线路
  - 多网卡选错出口

### 建立连接

选定线路后建立连接（android4 用伪 TLS + TCCM_HELLO）。选路成功而后续认证失败，应转 §1.2，不应继续在本业务追。

日志锚点：
  - `TCCM_HELLO`
  - `handShakeWithService`
  - `stls_ctx_init`
  - `mod_twf_cluster`
  - `schannel`

失败断点：
  - 伪 TLS / 握手失败
  - 选路成功但后续认证失败（转 §1.2）


## 四、常见误判

- 用 ping / ICMP 判断选路（windows 根本不做 ICMP 探测）。
- 在 debian 上按“多线路择优”排查：本端只连单一 addr，没有择优。
- 在 android4/android8 的 EasyConnect 日志里找选路：选路在 TCAgent。
- 把 debian `Restart=always` 反复出现的失败日志当成多个故障：条数≈重启次数。
- 把 iphone `last time login ip` 的 base64 串当乱码。


## 五、待确认项

- linux `SelectLine` 日志字面量未验证（源文档标 [待确认]）。
- android8 选路细节较 android4 简略，需真实抓包复核。


