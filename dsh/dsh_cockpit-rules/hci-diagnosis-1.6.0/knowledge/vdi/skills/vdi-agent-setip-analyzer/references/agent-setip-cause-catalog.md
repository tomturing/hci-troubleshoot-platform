# agent-setip（§6.5）候选根因目录

本文档是该业务候选根因的权威清单，按编号、日志锚点、支持条件与反证核对本案证据。

### 01 把静态 IP 下发与 IP 同步上报当成同一条链路（或跑到终端去查）

- 阶段：路径分流
- 依赖日志：kernel_log, vdc_log, rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `\[SfSys\] \[(INFO|WARN|ERROR)\]`
  - `\[VDAgent::(get_guest_ip4_mac_address|send_guest_ip4_mac_address)\]`
  - `recv agent exception report reply msg from vdc`
- 处置：**必须先分流**：「虚拟机里 IP 不对」看路径①（windows `[SfSys]` / linux `VMToolsAgentAPI/app.log`）；「VDC 显示 IP 不对」看路径②（VDC/宿主 `vdagent` 与 VDC 资源列表）。**两条链路都在虚拟机/平台侧，跟终端无关**，跑到终端去查必然 0 命中。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **先分清是哪条链路** | 「虚拟机里 IP 不对」→路径①（windows DbgView 看 `[SfSys]`；linux 看 VMToolsAgentAPI/app.log「设置ip」）；「VDC 显示 IP 不对」→路径②（vdagent.log 与 VDC 资源列表） | **两条链路都在虚拟机/平台侧，终端不参与**（本候选首要判据） |
| 2 | 按链路分流 | `虚拟机内 IP→02~07；VDC 显示→09` | 进入对应流程 |
| 3 | 取到对应证据 | `按分流结果抓到该链路的日志/DbgView/app.log` | 证据齐全 |
| 4 | 按结论处置 | `按分流候选结论修复` | IP 正确=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 02 虚拟机代理读不到 hypervisor 元数据（windows SfSysPrep 的 CPUID json 解析失败）

- 阶段：路径①：虚拟机生效（代理）
- 依赖日志：kernel_log
- 适用端：全部支持端
- 日志锚点：
  - `Fail to parse json file Result: -?\d+`
  - `json_parse fail\.`
  - `vmtype =\d+\.`
- 处置：`SfSysPrep` 用 `json_parse` 解析 hypervisor 通过 CPUID 暴露的配置；`Fail to parse json file Result: N` 表示**拿到的元数据不是合法 JSON 或长度不对**。此时 VDC 再怎么下发也不会生效——查 VMP 侧写入与 CPUID 暴露长度。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 抓 DbgView 看 json_parse | windows 虚拟机开内核调试/WinDbg 的 DbgView，`grep -i "Fail to parse json file Result"` | 命中 `Result: N`=**拿到的元数据不是合法 JSON 或长度不对**（本候选） |
| 2 | 确认这是最高优先级 | `此时 VDC 再怎么下发也不会生效` | 确认先修元数据 |
| 3 | 查 VMP 侧写入与 CPUID 长度 | `VMP 侧确认写入 CPUID 的配置内容与暴露长度正确` | 定位到写入/长度问题=根因 |
| 4 | 修复后复测 | `修复后重启虚拟机验证 IP` | IP 正确=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 03 静态 IP 策略状态为未设置（ip state 为 UNKOWN/NOT_SET），代理主动跳过设 IP

- 阶段：路径①：虚拟机生效（代理）
- 依赖日志：kernel_log
- 适用端：全部支持端
- 日志锚点：
  - `ip state =\d+\.`
  - `don't need set the guest ip address\.`
  - `name_mode =\d+\.`
- 处置：**这不是故障**：`ip state =%d` 输出后紧跟 `don't need set the guest ip address.`，说明下发的 `vmipstate` 是 `VM_GUEST_UNKOWN`/`VM_GUEST_NOT_SET`（策略未选静态 IP）。若要静态 IP，先改 VDC 策略。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 看这两行是否成对 | windows 虚拟机 DbgView `grep -iE "ip state =\|don't need set the guest ip address"` | 两行成对出现=**不是故障**（策略未选静态 IP，本候选） |
| 2 | 确认 vmipstate 取值 | 确认下发的 `vmipstate` 为 `VM_GUEST_UNKOWN`/`VM_GUEST_NOT_SET` | 命中=策略未选静态 IP |
| 3 | 改 VDC 策略 | `VDC 控制台 -> 策略组 -> 静态 IP，选中静态 IP 配置` | 策略已选静态 IP |
| 4 | 重新登录复测 | `重启虚拟机/重新登录验证` | 静态 IP 生效=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 04 找不到匹配的网卡（非 FastIO/e1000/RTL8139），静态 IP 无法落盘

- 阶段：路径①：虚拟机生效（代理）
- 依赖日志：kernel_log
- 适用端：全部支持端
- 日志锚点：
  - `Not find the correct network card, so don't set the guest ip\.`
  - `get adapter guid fail\.`
- 处置：`SfSysPrep` 只认白名单网卡（`Sangfor FastIO` / `Intel(R) PRO/1000 MT` / `Realtek RTL8139*` / `Inspur FastIO`）。**虚拟机换了 virtio 或第三方网卡就会命中这句**，静态 IP 不生效。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 看网卡型号白名单 | windows 虚拟机内 `ipconfig /all` 或设备管理器看网卡型号 | **`SfSysPrep` 只认 `Sangfor FastIO` / `Intel(R) PRO/1000 MT` / `Realtek RTL8139*` / `Inspur FastIO`**（本候选） |
| 2 | 确认是否换了网卡 | `确认是否改为 virtio 或第三方网卡` | 命中=静态 IP 不生效 |
| 3 | 换回白名单网卡 | `把虚拟机网卡换回受支持型号` | 网卡在白名单 |
| 4 | 重启复测 | `重启虚拟机验证 IP` | 静态 IP 生效=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 05 静态 IP 写注册表失败（DNS/IP/掩码/网关任一 set reg 失败）

- 阶段：路径①：虚拟机生效（代理）
- 依赖日志：kernel_log
- 适用端：全部支持端
- 日志锚点：
  - `Failed to set reg \S+ (DNS server|ip address|subnet mask|default gateway) \S+,error code = \d+\.`
  - `Reg(SetStringValue|SetDWORDValue|SetMultiStringValue) success, Path:\S+, (NameServer|EnableDHCP|IPAddress|SubnetMask|DefaultGateway)`
- 处置：`SfSysPrep` 最终是**写虚拟机注册表**（`EnableDHCP`/`IPAddress`/`SubnetMask`/`DefaultGateway`/`NameServer`）。任一 `Failed to set reg ... error code = N` 即该字段未生效，对照同段的 `RegSet* success` 判断哪个字段断了。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 看注册表写入错误 | windows 虚拟机 DbgView `grep -iE "Failed to set reg .* error code =" <[SfSys]>` | 命中某字段失败=该字段未生效（本候选） |
| 2 | 对照同段成功行 | 同段 `grep -iE "RegSet.*success"` 看哪些字段写成功 | 定位到失败字段 |
| 3 | 查注册表权限 | 虚拟机 `reg query` 对应网卡键，确认 SYSTEM 有写权限 | 权限不足=根因 |
| 4 | 修复后复测 | `修复权限后重启虚拟机` | 四字段均写入成功=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 06 计算机名设置失败（ReadComputerName / SfSetComputerName 失败）

- 阶段：路径①：虚拟机生效（代理）
- 依赖日志：kernel_log
- 适用端：全部支持端
- 日志锚点：
  - `ReadComputerName Failed`
  - `SfSetComputerName Failed Error \d+`
  - `set modify computer name flag Failed Error \d+`
  - `HostName:%S`
- 处置：路径①除了 IP 还管**计算机名**：`ReadComputerName Failed` 取不到当前名，`SfSetComputerName Failed Error N` 改名失败。`HostName:%S` 是成功落值的位置。计算机名不对要单独查这条，别和 IP 混。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查计算机名两行 | windows 虚拟机 DbgView `grep -iE "ReadComputerName Failed\|SfSetComputerName Failed Error\|HostName:"` | 读失败或改名失败=`HostName:%S` 不会出现（本候选） |
| 2 | 确认和 IP 分开查 | `**计算机名要单独查这条，别和 IP 混在一起**` | 确认排查目标 |
| 3 | 查改名失败原因 | `查名称是否含非法字符/超长/权限不足` | 定位到原因=根因 |
| 4 | 修复后复测 | `修正名称或权限后重启虚拟机` | `HostName:` 落值、计算机名正确=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 07 在用户态/终端日志里找代理记录（windows SfSysPrep 是内核驱动，只走 DbgPrint；linux 看 VMToolsAgentAPI/app.log）

- 阶段：路径①：日志可见性
- 依赖日志：kernel_log, rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `\[SfSys\] \[TRACE\]`
  - `\[SfSys\] \[dbg\]`
  - `\[SfSys\] \[(INFO|WARN|ERROR)\] \[\w+\]`
  - `VMToolsAgentAPI.*设置ip`
- 处置：**关键可见性事实**：windows `SfSysPrep` 的 `WriteLogA` 最后一行就是 `DbgPrint`，**没有落任何磁盘日志文件**，只在**内核调试/串口/WinDbg 抓的 DbgView** 里可见，**`vdshell.log`/事件查看器/终端日志里永远找不到 `[SfSys]` 行**。linux 虚拟机则看 `VMToolsAgentAPI/app.log` 的「设置ip」。查不到不等于没执行。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **接受这个可见性事实** | windows `SfSysPrep` 的 `WriteLogA` 最后一行就是 `DbgPrint`，**不落任何磁盘日志** | 确认不再在 `vdshell.log`/事件查看器/终端里找 `[SfSys]`（命中本候选） |
| 2 | 用正确方式看 | windows：开内核调试/串口/WinDbg 用 DbgView 抓 `[SfSys]`；linux：看 `VMToolsAgentAPI/app.log` | 能抓到对应记录 |
| 3 | **查不到≠没执行** | `磁盘日志里没有不代表没跑` | 确认判据 |
| 4 | 按证据处置 | `按 02~06 分析` | 定位到具体环节=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 08 linux 虚拟机设置了静态 IP 不生效（VMToolsAgentAPI/app.log「设置ip」失败或未执行）

- 阶段：路径①：虚拟机生效（linux）
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `VMToolsAgentAPI.*设置ip.*(fail|失败|error)`
  - `设置ip.*失败`
- 处置：**linux 虚拟机不走 `SfSysPrep`，走 `VMToolsAgentAPI`**（`app.log` 打「设置ip」）。「设置ip」失败或压根没记录时，先确认 VMP 已写入元数据，再查 VMToolsAgentAPI 的权限/网卡名/元数据格式。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认是 linux 虚拟机 | 确认虚拟机操作系统类型**不是** windows（不走 `SfSysPrep`） | linux 虚拟机 → 找 `VMToolsAgentAPI/app.log`（本候选） |
| 2 | 看「设置ip」记录 | linux 虚拟机 `grep -iE "设置ip" <VMToolsAgentAPI/app.log>` | 无记录或失败=命中 |
| 3 | 查元数据与权限 | `确认 VMP 已写入元数据；查 VMToolsAgentAPI 权限/网卡名/元数据格式` | 定位到原因=根因 |
| 4 | 修复后复测 | `修复后重启 linux 虚拟机验证 IP` | 静态 IP 生效=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 09 宿主 vdagent 采集 IPv4/MAC 失败（GetAdaptersInfo 失败或参数越界）

- 阶段：路径②：请求-应答
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `get_guest_address GetAdaptersInfo 1 fail, err=\d+!`
  - `get_guest_address GetAdaptersInfo 2 fail, err=\d+!`
  - `\[VDAgent::get_guest_ip4_mac_address\]the parameter (poionter is null|addrLen is too small)!`
  - `\[VDAgent::send_guest_ip4_mac_address\] get_guest_ip4_mac_address failed!`
- 处置：路径②收到 `VD_AGENT_GUEST_ADDRESS` 后走 `get_guest_ip4_mac_address`，`GetAdaptersInfo` 失败（错误码见 `err=N`）即采集不到地址，随后 `send_guest_ip4_mac_address` 打 `get_guest_ip4_mac_address failed!` 并**不发应答**。注意源码里 `poionter` 是原样拼写错误，必须照抄才能匹配。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查采集失败锚点 | `grep -iE "get_guest_ip4_mac_address fail\|GetAdaptersInfo" <vdagent 日志>` | 命中 `err=N`=采集不到地址（本候选） |
| 2 | 按 err 定性 | 常见 err 对应 `GetAdaptersInfo` 失败（网卡异常/权限） | 明确失败类型 |
| 3 | 查网卡状态 | 虚拟机 `ipconfig /all` 确认网卡正常启用 | 网卡异常=根因 |
| 4 | 修复后复测 | `修复网卡后重新登录` | 地址可采集=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 10 把 handle_client_ip_address 当「设置 IP」，或以为支持 IPv6，或跑到终端去查

- 阶段：误判与相邻业务
- 依赖日志：rcserver_log, kernel_log
- 适用端：全部支持端
- 日志锚点：
  - `handle_client_ip_address`
  - `get_guest_ip4_mac_address`
  - `(终端|client).{0,20}(request_guest_address|CWatermarkMgr::UpdateAddress)`
- 处置：`VDAgent::handle_client_ip_address` 处理的是**客户端上报自身地址**，不是给虚拟机设 IP；采集函数名 `get_guest_ip4_mac_address` 即证据——**只采 IPv4 + MAC，不支持 IPv6**，所以 **IPv6 环境下取不到地址不是 bug**。**本业务只与 VDC 和 qemu 交互，跟终端无关**，终端里的 `request_guest_address` 是为水印服务，不是本业务链路。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认场景口径** | `确认是否为 IPv6-only；确认是否在终端日志里找本业务` | 采集函数 `get_guest_ip4_mac_address` **只采 IPv4 + MAC**；本业务**终端不参与**（本候选） |
| 2 | **确认不是缺陷** | `VDAgent::handle_client_ip_address` 处理的是客户端上报自身地址，不是给虚拟机设 IP | 确认口径，不按 bug 提交 |
| 3 | 向用户说明 | `说明 IPv6 取不到地址属设计范围；终端水印取址是另一业务` | 用户理解 |
| 4 | 按需处置 | `需要 IPv6 显示则走产品需求；终端水印问题转水印业务` | 需求明确=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。


