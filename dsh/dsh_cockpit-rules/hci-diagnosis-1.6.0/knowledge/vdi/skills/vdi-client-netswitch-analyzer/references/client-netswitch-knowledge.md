# client-netswitch（§1.6 / #45）业务知识

有线双网口瘦终端在内外两个有线网口之间切换（物理开关）后，重新探测链路、重走选路与握手，并恢复长连接与会话

## 一、业务链路

```
-> 终端监听有线网口状态变化（android4：TCAgent 侧；android8：WiredService 管 eth0/eth1 两块有线网口）
-> TCAgentSocket / EasyConnect 断开并重建到 vdc::schannel:443
-> 重走 §1.1 选路与握手
-> vdc::tcmgrd 重新 Hello，TCAgentSystem 恢复 TimeQuery
-> 已建立会话由 RdpSession.processDisconnected 判定 NETWORK_OFFLINE 后重连
```

## 二、各端实现差异（先看这张表，再读对应端文档）

各端实现名与绘制方式不同，按 `terminal_type` 只读本端那一行对应的端文档。

| 终端 | 本端实现要点 |
|---|---|
| Android4 瘦终端 | TCAgent 侧监听有线双网口状态变化（`eth0`/`eth1`，物理开关切换内外网）→ `TCAgentSocket` 断开重建 `vdc::schannel:443` → 重走选路握手 → `tcmgrd` 重新 Hello → `TCAgentSystem` 恢复 TimeQuery → `RdpSession.processDisconnected` |
| Android8 瘦终端 | `WiredService` 管理 `eth0`/`eth1` → `TCAgent` 读网络状态上报 `vdc::tcmgrd` → `vdc::mod_twf` 经 `/por/conf.csp` 下发网络策略 → `WiredService` 应用路由 → `EasyConnect` 重建连接 |
| Debian 瘦终端 | 源文档仅有索引声明“双网切换本端支持”，**实现节悬空（§3.15 实际是终端免密登录 #48）**，本端具体实现与日志未采到 |


**三个端都只覆盖「有线双网口」在内外网口间的切换（不含有线⇄Wi-Fi）；各自实现不同，判据不能互套**：
- android4：**有线双网口（eth0/eth1，物理开关切换内外网）**，**没有 ConnectivityManager 注册代码证据**，切换事件如何驱动重新探测未逐行核实。判据**只看 `NetDetector` 三行日志**，本端没有第二种双网实现路径。
- android8：**有真实双网口（内网/外网 eth0/eth1）**，`WiredService` 管网卡与 DHCP，路由策略由 `vdc::mod_twf` 经 `/por/conf.csp` 下发。切换后连不上**先查路由表，再查 WiredService**。
- debian：**源文档只有索引表一句“双网切换本端支持”，实现节悬空**（章节指向 §3.15，而 §3.15 实际是终端免密登录）。**具体实现与日志未采到**，排障只能按有线双网口的通用切换链路走，不能编造本端专有日志。


## 三、公共阶段、日志锚点与失败断点

### 链路事件检测

本业务只针对有线双网口（内外网口，物理开关切换）；android4 由 TCAgent 侧监听网口状态变化，android8 由 WiredService 管 eth0/eth1；定制镜像可能不回调网络恢复事件。

日志锚点：
  - `NetDetector`
  - `WiredService`
  - `eth0`
  - `eth1`

失败断点：
  - 网口切换事件不回调（定制镜像）
  - WiredService 未响应链路变化

### 重建链路与握手

切换后 TCAgentSocket 断开重建到 vdc::schannel:443，重走 §1.1 选路与握手。

日志锚点：
  - `TCAgentSocket`
  - `schannel`
  - `linkProto`
  - `linkMode`

失败断点：
  - 重建 :443 失败
  - 选路选到不可达网段
  - 代理/直连模式判定错误

### 服务端重新登记

vdc::tcmgrd 重新 Hello，终端会话登记才恢复。

日志锚点：
  - `tcmgrd`
  - `HELLO`
  - `TCCM_HEARTBEAT`

失败断点：
  - tcmgrd 未收到新 HELLO
  - 会话登记残留导致冲突

### 会话与探测恢复

`mInitIp` = 会话目标 IP，`stop net detect` = 探测结束；切换后 `mInitIp` 没变但连不上 = 没重新探测。

日志锚点：
  - `mInitIp`
  - `stop net detect`
  - `processDisconnected`
  - `NETWORK_OFFLINE`

失败断点：
  - 切换后未重新探测（无新 mInitIp）
  - NETWORK_OFFLINE 后依赖事件未回调不重连


## 四、常见误判

- **把「有线⇄Wi-Fi」之间的切换当成本业务**：本业务只覆盖有线双网口在两个有线网口间的切换；单有线网口 + Wi-Fi 的组合不是双网，不应在本业务内排查。
- 把 android4 的双网切换当应用层功能查代码：**它是整机镜像带来的能力**，本端没有 ConnectivityManager 注册代码。
- 用 android8 的“查路由表”套路查 android4：两端双网语义完全不同。
- 在 debian 上找本端专有双网日志：**源文档实现节缺失**，找下去只会浪费排查时间。
- 把 `NETWORK_OFFLINE` 当最终结论：它只是状态标记，关键是有没有网络恢复事件触发重连。
- 忽略 `linkMode` 判断：`SRAP_LINK_MODE_DIRECT` 与代理模式的超时判定不同。


## 五、待确认项

- android4 双网切换事件驱动重新探测的具体链路未逐行核实（源文档标注 [待确认]）。
- debian 双网切换实现与日志在源文档缺失（悬空引用），需另行补采。


