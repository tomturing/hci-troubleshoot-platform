# vdc-setuptc（§7.3）业务知识

管理员在终端管理页点开机 → PHP startUpClient 校验操作权限、按 tc_feature 能力位过滤型号、校验区域权限 → myPopen 异步执行 tc_startup.sh → 脚本查 tcinfo.state=0 拼 MAC → wakeonlan 逐 MAC 发 102 字节魔术包到 255.255.255.255:32767 → 终端网卡上电

## 一、业务链路

```
-> 管理员在终端管理页点开机（startUpClient）
-> PHP 侧校验操作权限 → 按 tc_feature 能力位过滤终端型号 → 校验区域权限
-> myPopen 异步执行 tc_startup.sh（页面立刻返回 ERROR_OK）
-> 脚本用 dbctl 查 tcinfo 中 state=0 的终端并拼 MAC 列表
-> wakeonlan 逐 MAC 发 102 字节魔术包（UDP 255.255.255.255:32767）
-> 终端网卡在关机态收到 Magic Packet 并上电
-> 脚本重查 tcinfo.state 判断是否成功（最多 3 轮 / 45 秒）
```

## 二、平台组件职责（本业务与终端无关）

**终端只承载浏览器、不参与业务处理**；证据全在 VDC 侧（Web 层、业务服务、底层执行）。

**按「包出没出去」分界，一步定位责任方**——这是本业务的核心方法：
- **第 1 步：判断是「被过滤掉」还是「发了包」**：
  - **`tc_feature` 能力位**（`client_feature % 2 = 1`）：**该型号不在可开机名单里，一个包都不会发**——这是「某些型号根本叫不醒」的机制原因，**修 `tc_feature`，不是查网络**。
  - **`tcinfo.state`**：脚本只处理 `state = 0`，**非 0 的终端根本不会收到包**——「部分终端叫不醒」的头号原因。**`tcinfo` 由终端注册上报写入，表里没记录 = 从没注册，叫醒无从谈起**。
  - **区域权限**：`CheckIsEnableEditObj` 不过会直接返回「操作失败，无客户机的操作权限」——**分权管理下「能看到但点不了开机」就是这条**。
- **第 2 步：页面返回 `ERROR_OK` 不能当成功**：`myPopen` 是异步的，**只表示命令已提交给 shell**；`WriteLog(..."开机命令已经成功发送")` 也**只表示提交**。
- **第 3 步：看脚本日志**：`logtool ... "tc_startup.sh" "start up failed! client: [...]"`：
  - **级别是 INFO（`2`）**——**不进告警、也不会被 ERROR 过滤抓到**，**「控制台没有任何告警」不代表没失败**；
  - **方括号里是 `hardsn` 不是 MAC**（SQL 第 4 列）。
- **第 4 步：抓包定性**：`tcpdump -i any 'udp port 32767'`——**有包 = VDC 侧无责**（问题在广播域或终端网卡 BIOS 设置）；**没包 = VDC 侧没发出去**。
- **第 5 步：批量陷阱**：**`wakeonlan` 第 k 个 MAC 失败即返回 `-2` 中止，后面 MAC 一包未发**——**「列表里靠后的终端全都没醒」就是这条**，要逐个 MAC 手工发定位触发者。
- **两条设计边界**：**跨网段叫不醒是广播域限制**（`255.255.255.255` 穿不过路由器）；**「终端实际上电了脚本仍报失败」是 `tcinfo.state` 没被上报刷新**（3 轮 45 秒后无条件报失败）——**报失败不等于没醒**。
- **不要与 `arpnotify` 混**：`arpnotify` 是**免费 ARP 刷新网关**，只在「LB 启用 + 角色 Director + clusterd 在」三条件同时满足时才动，否则**静默睡眠且不报错**。


## 三、公共阶段、日志锚点与失败断点

### 控制台过滤（能力位 / 状态 / 权限）

三道过滤任一不过都不会发包；**页面成功只代表已提交**。

日志锚点：
  - `startUpClient`
  - `GetStartUpTypeList`
  - `tc_feature`
  - `client_feature`
  - `tcinfo`
  - `state = 0`
  - `CheckIsEnableEditObj`
  - `ERROR_NO_OBJ_AREA_RIGHT`

失败断点：
  - **型号不在 `tc_feature` 能力位白名单**
  - **`tcinfo.state != 0`**
  - **区域权限不足**

### 脚本执行与查库

`myPopen` 异步，页面不等待结果。

日志锚点：
  - `tc_startup.sh`
  - `myPopen`
  - `dbctl`
  - `db_console`
  - `hardsn`
  - `开机命令已经成功发送`

失败断点：
  - **把 `ERROR_OK` 当成功**
  - **`dbctl` 查不到终端**

### 魔术包发送

一次性 CLI；102 字节；逐 MAC 一 socket；失败即中止。

日志锚点：
  - `wakeonlan`
  - `send_broad_package`
  - `SO_BROADCAST`
  - `255.255.255.255`
  - `32767`
  - `102`
  - `RET_PARAM_INVALID`
  - `RET_CORE_ERROR`

失败断点：
  - **`-1` 参数错（MAC 非 17 字符）**
  - **`-2` socket/setsockopt 失败**
  - **第 k 个 MAC 失败中止后续全不发**

### 跨网段与终端侧

有包 = VDC 无责；跨网段属架构限制。

日志锚点：
  - `255.255.255.255`
  - `tcpdump`
  - `udp port 32767`
  - `BIOS`
  - `网络唤醒`

失败断点：
  - **跨网段叫不醒（广播穿不过路由器）**
  - **终端 BIOS 未开网络唤醒**

### 结果核验

判据是 `tcinfo.state` 变非 0，不是 `wakeonlan` 返回值。

日志锚点：
  - `start up failed! client`
  - `tcinfo.state`
  - `InfoLog`
  - `logtool`
  - `3 轮`
  - `45 秒`

失败断点：
  - **失败日志是 INFO，不进告警**
  - **列表里是 hardsn 不是 MAC**
  - **上电了但 state 没刷新 → 报失败**


## 四、常见误判

- **把页面 `ERROR_OK` 当成功**：`myPopen` 异步，**只表示命令已提交给 shell**。
- **在告警中心找不到失败就以为没失败**：`start up failed!` 是 **INFO 级别（level 2）**，**不进告警**。
- **拿日志方括号里的值当 MAC**：那是 **`hardsn`（硬件序列号）**，SQL 第 4 列。
- **在 `ps` 里找 `wakeonlan`**：**一次性 CLI**，生命周期几毫秒，看不到是正常的。
- **认为 `wakeonlan` 返回 `0` 就代表包到了终端**：`sendto` 的返回值**根本没检查**，返回 `0` 只证明 socket 建成了。
- **手工用逗号分隔 `-macs` 复现**：内部按 **18 字节（`MAC_STR_LEN+1`）步长**切分，**逗号分隔会解析错位**。
- **把「靠后的终端全都没醒」当网络问题**：**第 k 个 MAC 失败即中止，后续一包未发**。
- **「某些型号叫不醒」去查网络**：先查 `tc_feature.client_feature % 2`——**型号可能根本不在白名单**。
- **「终端明明开了却报失败」当没醒**：`tcinfo.state` 未被上报刷新，**3 轮 45 秒后无条件报失败**。
- **把 `arpnotify` 静默当故障**：三个前置条件不满足时**静默睡眠且不报错**，是设计。
- **跨网段叫不醒当 VDC bug**：广播 `255.255.255.255` **穿不过路由器**，是网络设计前提。


## 五、待确认项

- `tcinfo` 由终端注册上报写入的具体上报接口分册未给。
- `tc_feature.client_feature` 各位的完整语义（除第 0 位「支持网络唤醒」）分册未给。
- `MaxConnections` 与页面 503 的关系分册未给。
- `startUpList` 的分批策略（一次最多多少台）分册未给。
- 魔术包端口 `32767` 是否可配置分册未给。
- 终端从接收魔术包到上电的耗时预期分册未给。

