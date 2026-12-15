# atrust-login（§3.24 / §3.23 / §3.25（索引 #47））业务知识

aTrust 隧道场景下浏览器经本地 Agent 联动拉起客户端，并通过外部认证分支完成登录

## 一、业务链路

```
-> 浏览器访问 VDC 认证页（经 aTrust 隧道）
-> 页面脚本探活本地 Agent（端口规则同 browser-login）
-> Agent 取 aTrust 信息（GetAtrustInfo / CAuthAtrust / AuthByAtrustCode）
-> Agent 拉起客户端并走外部认证分支
-> 认证成功后进入 §2.1 资源列表
```

## 二、各端实现差异（先看这张表，再读对应端文档）

各端实现名与绘制方式不同，按 `terminal_type` 只读本端那一行对应的端文档。

| 终端 | 本端实现要点 |
|---|---|
| Windows 客户端 | 入口同为 `vECAgent.exe` 本地 HTTPS Agent，认证走 `CAuthAtrust` 外部认证分支 |
| macOS 客户端 | `CSAgent` 的 `GetAtrustInfo` 取 aTrust 信息后联动，`UDMManager` 认证 |
| Linux 客户端 | `AuthService::AuthByAtrustCode` 处理外部认证；样板 `grep -i atrust` 0 命中，结论为知识库级 |


**三端共用 Agent 通道，只有认证分支不同**：
- windows：外部认证分支 `CAuthAtrust`；**aTrust 场景应走代理，直连导致登录不上**，典型处置是替换 `rvlsession.exe` 强制走代理。Agent 端口仍为动态（`53430+11n`）。
- mac：`CSAgent GetAtrustInfo` 取 aTrust 信息后联动；aTrust 场景同样不应直连，处置是替换为强制走代理的会话文件。
- linux：`AuthService::AuthByAtrustCode`；**样板 `grep -i atrust` 0 命中，本端 aTrust 结论仅到知识库级**，现场日志缺失时不得断言端特有原因。


## 三、公共阶段、日志锚点与失败断点

### Agent 通道与 aTrust 信息

atrust-login 与 browser-login 共用 Agent 通道，端口规则完全一致。

日志锚点：
  - `GetAtrustInfo`
  - `CAuthAtrust`
  - `AuthByAtrustCode`
  - `ECAgent`
  - `vdi_webui_agent`

失败断点：
  - Agent 未监听
  - 取不到 aTrust 信息
  - aTrust 未连接

### 外部认证

认证走外部认证分支，不产生普通账号认证请求。

日志锚点：
  - `CAuthAtrust`
  - `AuthByAtrustCode`
  - `UDMManager`

失败断点：
  - 外部认证令牌无效
  - aTrust 用户与 VDI 用户未映射

### 网络路径（代理 vs 直连）

**aTrust 场景不需要直连访问**，直连必然失败。

日志锚点：
  - `rvlsession`
  - `proxy`
  - `直连`
  - `aTrust 隧道`

失败断点：
  - 客户端直连而非走 aTrust 隧道
  - 会话文件未强制走代理

### 拉起客户端

与 browser-login 相同的拉起链路与坑。

日志锚点：
  - `SangforCSClient`
  - `SangforVDIClient`
  - `vdi_client`
  - `StartService`

失败断点：
  - Agent 判断进程存在不重启
  - 拉起参数缺失


## 四、常见误判

- 把 aTrust 登录失败当普通账号认证失败去查 §1.2：**它走的是外部认证分支，不会产生普通认证请求**。
- 忽略“直连 vs 代理”：aTrust 隧道场景下客户端直连必然登录不上，这是本业务第一原因。
- 在 linux 上按端特有日志下结论：**样板 aTrust 0 命中**，结论只能到知识库级。
- 把 windows `rvlsession.exe` 替换当成客户端升级：它是强制走代理的专用替换件。
- **「aTrust 连不上 Agent」不要只停在候选 02（泛泛的“未监听”）**：它已细分为 07（端口被占用）、08（权限/安全软件拦截）、09（缺依赖库/启动时内存不足）、10（进程崩溃或被 OOM 强杀），命中具体判据时按对应候选的专有流程处置。
- **进程异常退出/拉起失败必须结合系统日志**：异常退出查是否崩溃（segfault/WER）或被 OOM 强杀（`dmesg`/`system.log` 的 oom-killer）；启动失败查是否内存不足、缺依赖库、被安全软件拦截。不要只凭客户端日志下结论。


## 五、待确认项

（无）

