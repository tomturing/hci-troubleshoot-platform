# client-rclist（§2.1）业务知识

认证成功后终端请求资源列表、按端规则过滤并渲染用户可见资源（虚拟机/共享桌面/远程应用）

## 一、业务链路

```
-> 终端发起资源列表请求（/por/rclist.csp，UDM 环境走 udm_rclist.csp）
-> vdc::rclist 按 twfid 与权限返回资源 XML
-> 终端解析资源条目（各端解析器不同）
-> 终端按端规则过滤条目
-> 终端渲染资源页（部分端解析与渲染在不同进程）
```

## 二、各端实现差异（先看这张表，再读对应端文档）

各端实现名与绘制方式不同，按 `terminal_type` 只读本端那一行对应的端文档。

| 终端 | 本端实现要点 |
|---|---|
| Windows 客户端 | `SangforCSClient` 请求 `/por/rclist.csp`，解析 `szSvc` 资源条目；老版本借 **WinINet** |
| macOS 客户端 | `CSAgent` 发起（`Agent::GetConfig(XML_RESOURCE)` → `/por/rclist.csp?rnd=1234`），`RcManager`/`RcParser` 解析 |
| Linux 客户端 | `vdi_client` 的 `RcParser` 解析，`vdi_local_client` 的 `resourcepage` 渲染（**跨两个进程**） |
| Debian 瘦终端 | `adesk-ec` 请求 `/por/rclist.csp?type=cs`；**不过滤 sbc2 资源** |
| Android4 瘦终端 | `RcNavActivity`→`RcGrpFragment`→`DataManager`→`ResourceManager` 解析→`filterRc` 过滤；**静默丢弃 protocol_version=2** |
| Android8 瘦终端 | `EasyConnect` 请求 rclist → `ConnectActivity` 渲染；资源分组 + 终端绑定双重限制 |
| iPhone 客户端 | `RcListViewController` → `/por/rclist.csp?type=cs` → `CheckResOrConfSha1` → 点资源 `RDPVisitor.visit:resource:` |
| Android 手机客户端 (aphone) | `SvpnActivity`→`RcGrpFragment.run`→`/por/rclist.csp`→`RcListFragment`；**两个日志文件缺一不可** |


**“资源少了”先分清是过滤还是故障——这是本业务最大的坑**：
- windows：老版本借 **WinINet**，**IE“阻止弹出窗口”/代理设置会直接导致资源拿不到**（本端特有）。
- mac：`RcManager` 解析，**`RcManager has no rclist` 是解析失败的独有判据**。
- linux：**解析在 `vdi_client`、渲染在 `vdi_local_client`，跨两个进程分开查**。
- debian：**不过滤 sbc2（protocol_version=2）资源**，由 `--rctype` 透传 spicec；资源页空取 `/por/rclist.csp` 原始 XML 比对。
- android4：`filterRc` **静默丢弃 protocol_version=2 资源**（预期行为！），`mInitIp` 比翻 TCAgent 日志更可靠。
- android8：`EasyConnect` 请求 + `ConnectActivity` 渲染；**资源分组 + 终端绑定双重限制**。
- iphone：`RcListViewController`；`Visit resource id`→`onServiceStarted` 两段必须顺序出现；**`ver=6.0.5` 是协议版本不是 App 版本**。
- aphone：**`logcat.log` 看流程、`process/<包名>.log` 看 HTTP 失败，两个文件缺一不可**；两条中文埋点顺序即“先配置后资源”。


## 三、公共阶段、日志锚点与失败断点

### 发起请求

请求 /por/rclist.csp；UDM 走 udm_rclist.csp。请求没发出与请求被拒要分开判定。

日志锚点：
  - `rclist.csp`
  - `udm_rclist.csp`
  - `GetConfig`
  - `RC_URL`
  - `RcGrpFragment`

失败断点：
  - 认证态失效请求没发出
  - 请求被 IE/代理拦截（windows）

### 服务端按权限返回

服务端按 twfid 与权限返回资源 XML；空列表可能是无授权，也可能是 VDC 侧隐藏。

日志锚点：
  - `mod_twf`
  - `rclist`
  - `count`
  - `XML`

失败断点：
  - twfid 失效 401
  - 用户无授权资源
  - 资源在 VDC 侧隐藏/属性不符

### 解析

各端解析器不同：mac `RcManager`、linux `RcParser`、android4 `ResourceManager`。

日志锚点：
  - `RcParser`
  - `ResourceManager`
  - `RcManager`
  - `has no rclist`

失败断点：
  - 解析失败
  - 解析出 0 条

### 过滤与渲染

过滤是预期行为，不是故障；渲染可能在不同进程（linux/debian）。

日志锚点：
  - `filterRc`
  - `resourcepage`
  - `ConnectActivity`
  - `RcListFragment`
  - `szSvc`

失败断点：
  - 按端规则过滤掉条目（预期行为）
  - 渲染进程/权限异常


## 四、常见误判

- 把 android4/8 丢弃 protocol_version=2 资源当故障：那是**预期行为**。
- 在 debian 上套用“丢弃 sbc2”：debian 不过滤 sbc2。
- 把 iphone `ver=6.0.5` 当 App 版本：那是协议版本（App 是 `Version: 6.9.4.3`）。
- 只看 aphone 的 logcat 不看 `process/*.log`：HTTP 失败只在后者。
- 在 linux 上只看渲染进程不看解析进程：两者是不同进程。


## 五、待确认项

- - android8 实现描述较简，过滤规则细节需真实包复核。

