# browser-login（§3.24 / §3.23 / §3.25（索引 #46））业务知识

浏览器访问 VDC 后通过本地 Agent 的 HTTPS 通道联动拉起 VDI 客户端并完成认证

## 一、业务链路

```
-> 浏览器访问 VDC 认证页
-> 页面脚本探活本地 Agent（https://127.0.0.1:<port>/ECAgent 或 /CSAgent）
-> 本地 Agent 校验 token 并处理 op（探活 / 重启 / 停止 / 拉起客户端）
-> Agent 拉起 VDI 客户端（带登录/资源参数）
-> 客户端走 §1.2 认证
```

## 二、各端实现差异（先看这张表，再读对应端文档）

各端实现名与绘制方式不同，按 `terminal_type` 只读本端那一行对应的端文档。

| 终端 | 本端实现要点 |
|---|---|
| Windows 客户端 | `vECAgent.exe` 作为本地 HTTPS Agent 承接浏览器/外部程序调用，端口 `53430 + 11n`（7 个候选） |
| macOS 客户端 | `CSAgent` 同时是本地 web 服务（mongoose HTTP），外部程序直接调它；`CSAgent cms` 拉起 `SangforVDIClient` |
| Linux 客户端 | `vdi_webui_agent` 本地 HTTPS 服务（**固定 31113**），`StartService` 拉起 `vdi_client` |


**三个端的 Agent 端口规则完全不同，先确认端口规则再查监听**：
- windows：`vECAgent.exe`，**端口不固定**——从 `53430` 起、步长 `11`、共 7 个候选，逐个探测，全占用才回退随机口（样板实测 `53430`）。**按固定端口排查必然找不到**。另有 `CLSIDFromProgID(CSClientManagerPrjVDI.CSClientManager.1) failed` = COM 注册损坏。
- mac：**Agent（`CSAgent`）同时就是本地 web 服务**（mongoose HTTP），Agent 挂则 web 服务同时挂（同进程）；有 `CSMonitor` 看护，短暂消失会自动恢复。
- linux：`vdi_webui_agent`，**端口固定 31113**（不是动态），`StartService` 拉起 `vdi_client`。


## 三、公共阶段、日志锚点与失败断点

### 浏览器端探活本地 Agent

页面脚本调 https://127.0.0.1:<port>/ECAgent?op=... 探活；端口规则各端不同。

日志锚点：
  - `ECAgent`
  - `CSAgent`
  - `__check_alive__`
  - `op=`

失败断点：
  - Agent 未启动
  - 端口探测失败（动态端口未按规则扫）
  - 浏览器/杀软拦截本地回环

### Agent 校验与处理

vECAgent 校验 token 后处理 op；mac/linux 的 web 服务与 Agent 同进程或独立进程。

日志锚点：
  - `szSessionHash`
  - `__restart_ecagent__`
  - `CLSIDFromProgID`
  - `cms::OnRead`
  - `WebServer`

失败断点：
  - token 校验失败
  - COM 组件注册损坏（windows）
  - 本地 web 服务未启动（mac/linux）

### 拉起客户端

Agent 拉起客户端时带登录/资源参数；网络恢复场景常因“进程存在”而不重启。

日志锚点：
  - `SangforCSClient`
  - `SangforVDIClient`
  - `vdi_client`
  - `StartService`

失败断点：
  - Agent 判断客户端进程已存在而不重启
  - 拉起参数缺失（登录/资源参数）

### 认证与代理路径

“浏览器能开网页、客户端不行”= 客户端进程不走代理（典型特征）。

日志锚点：
  - `proxy`
  - `系统代理`
  - `hosts`
  - `rvlsession`

失败断点：
  - 客户端进程不走系统代理（浏览器走）
  - aTrust 场景强制直连


## 四、常见误判

- **按固定端口查 windows `vECAgent`**：端口是 `53430 + 11n` 共 7 个候选，动态的。
- 在 linux 上按动态端口扫：linux **固定 31113**。
- 把“浏览器能开网页、客户端不行”当 VDC 故障：那是客户端进程不走代理。
- 网络恢复后登录失败只查认证：Agent 因“客户端进程已存在”而不重启，链路根本没重走。
- mac 上把 Agent 与 web 服务当两个可独立重启的东西：它们是同一进程。
- **「浏览器连不上 Agent」不要只停在候选 01（泛泛的“未监听”）**：它已细分为 07（浏览器本地网络权限）、08（端口被占用）、09（权限/安全软件拦截）、10（缺依赖库/启动时内存不足）、11（进程崩溃或被 OOM 强杀），命中具体判据时按对应候选的专有流程处置。
- **进程异常退出/拉起失败必须结合系统日志**：异常退出查是否崩溃（segfault/WER）或被 OOM 强杀（`dmesg`/`system.log` 的 oom-killer）；启动失败查是否内存不足、缺依赖库、被安全软件拦截。不要只凭客户端日志下结论。


## 五、待确认项

（无）

