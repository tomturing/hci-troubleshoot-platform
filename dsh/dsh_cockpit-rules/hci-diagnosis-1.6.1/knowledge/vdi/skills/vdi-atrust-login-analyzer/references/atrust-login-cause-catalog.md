# atrust-login（§3.24 / §3.23 / §3.25（索引 #47））候选根因目录

本文档是该业务候选根因的权威清单，按编号、日志锚点、支持条件与反证核对本案证据。

### 01 aTrust 场景客户端直连而非走隧道（应走代理）

- 阶段：阶段三：网络路径
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `aTrust.*(直连|direct).*(fail|失败|登录不上)`
  - `rvlsession.*(direct|直连)`
  - `(不需|不需要).*直连`
- 处置：替换 `rvlsession.exe`（windows）或会话文件（mac）为强制走代理的版本（Q2025122800122）。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认走代理版本 | 确认当前 `rvlsession.exe`（windows）/会话文件（mac）是否为强制走代理的版本 | 不是该版本=本候选（Q2025122800122） |
| 2 | 替换客户端文件 | `替换为强制走代理的版本` | 版本已替换 |
| 3 | 重启客户端 | `完全退出客户端后重启` | 生效 |
| 4 | 复测 | `重新登录` | 可正常接入=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 02 本地 Agent 未监听 / 取不到 aTrust 信息

- 阶段：阶段一：Agent 通道
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `GetAtrustInfo.*(fail|empty|error)`
  - `(InitMongoose|RunWebServer|listen port).*(fail|not start)`
  - `aTrust.*(not connected|未连接|未运行)`
- 处置：先确认 aTrust 本身已连接，再确认 Agent 监听（windows 动态端口 53430+11n、linux 固定 31113）。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **先确认 aTrust 已连接** | `确认 aTrust 客户端本身已连接到 aTrust 服务端` | 未连接=根因（本候选） |
| 2 | 查 Agent 监听 | windows 动态端口 `53430+11n`（扫 7 个候选口）；linux 固定 31113 | 无监听=根因 |
| 3 | 启动 Agent | `启动/重装 Agent 使其监听` | 端口在监听 |
| 4 | 复测 | `浏览器/客户端登录` | 可正常接入=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 03 外部认证失败（CAuthAtrust / AuthByAtrustCode 报错）

- 阶段：阶段二：外部认证
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `CAuthAtrust.*(fail|error|invalid)`
  - `AuthByAtrustCode.*(fail|error|invalid)`
  - `atrust.*(认证失败|auth fail|token invalid)`
- 处置：核对 aTrust 用户与 VDI 用户的映射关系；确认外部认证令牌未过期。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 核对用户映射 | `核对 aTrust 用户与 VDI 用户的映射关系` | 映射错=根因（本候选） |
| 2 | 查令牌是否过期 | `确认外部认证令牌未过期` | 过期=根因 |
| 3 | 修正映射或续令牌 | `修正映射关系/重新获取令牌` | 认证通过 |
| 4 | 复测 | `重新登录` | 可正常接入=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 04 Agent 判断客户端进程已存在而不重启（网络/aTrust 状态变化后）

- 阶段：阶段四：拉起客户端
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `(client|客户端).*process.*(exist|已存在).*(not restart|不重启|skip restart)`
  - `aTrust.*(reconnect|重连).*(无法登录|login fail)`
- 处置：替换客户端文件，或手动结束客户端进程后重试（Q2026010500785）。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认现象 | `确认登录卡住或报错（Q2026010500785）` | 符合=本候选 |
| 2 | 替换客户端文件 | `替换客户端文件` | 已替换 |
| 3 | 或手动结束进程后重试 | `手动结束客户端进程后重新登录` | 可继续 |
| 4 | 复测 | `重新登录` | 可正常接入=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 05 aTrust 场景连接不上 VDC（隧道选路/域名解析）

- 阶段：阶段二：外部认证
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `(resolve|解析).*(domain|域名).*(fail|失败)`
  - `aTrust.*VDC.*(不可达|unreachable|timeout)`
  - `(proxy|代理).*(not|未).*(system|系统级)`
- 处置：让代理/aTrust 做系统级流量代理，或写 hosts；确认隧道内 VDC 路由可达。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **做系统级代理或写 hosts** | `让代理/aTrust 做系统级流量代理，或写 hosts 指向 VDC` | 应用层代理不生效=本候选 |
| 2 | 确认隧道内路由 | 确认隧道内 VDC 路由可达（`Test-NetConnection`） | 不可达=根因 |
| 3 | 配置后复测 | `按结论配置后重新登录` | 可正常接入=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 06 本端 aTrust 实现未被现场日志验证（linux），只能给出知识库级判断

- 阶段：阶段二：外部认证
- 依赖日志：client_log
- 适用端：linux
- 日志锚点：
  - `atrust.*(0 命中|未验证|KB)`
  - `AuthByAtrustCode`
- 处置：结论标注为知识库级：按通用 aTrust 链路（隧道→Agent→外部认证）排查，并建议补采现场日志。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **标注为知识库级结论** | `本端只有通用 aTrust 链路（隧道 → Agent → 外部认证）` | 报告须标注为知识库级结论（本候选） |
| 2 | 按通用链路排查 | `逐段核对隧道是否建立、Agent 是否监听、外部认证是否通过` | 定位到断点 |
| 3 | 补采现场日志 | `建议补采 aTrust 与 VDI 两侧日志` | 证据齐全 |
| 4 | 按结论处置 | `按链路结论修复` | 可正常接入=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 07 aTrust 无法连接终端 Agent：Agent 监听端口被其它进程占用

- 阶段：阶段一：Agent 通道
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `(listen|bind).*(port).*(in ?use|already|被占用|占用|EADDRINUSE)`
  - `(53430|31113).*(bind|listen).*(fail|error|occupied)`
- 处置：先定位是哪个端口、被哪个进程占用（netstat/ss 按端口查 PID，再按 PID 反查进程名），确认占用者不是 Agent；处置：结束冲突进程，或让 Agent 改用未占用口（windows 53430+11n 共 7 个候选可避让；linux 固定 31113 需腾出）。判据：Agent 进程在跑但绑定端口失败 / 端口被他人占用。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **先确认 aTrust 已连接** | `确认 aTrust 客户端本身已连到 aTrust 服务端（隧道建立）` | aTrust 正常但 Agent 连不上 → 进入端口排查（本候选） |
| 2 | **查是哪个端口、被哪个进程占用** | windows：`netstat -ano \| findstr LISTENING \| findstr 53430`（53430+11n 逐个试），取最后一列 PID；linux：`ss -lntp \| grep 31113`（或 `netstat -lntp \| grep 31113`），取 pid/进程名 | 拿到**监听该端口的 PID**；占用者不是 Agent = 本候选 |
| 3 | 按 PID 反查占用进程名 | windows：`tasklist /FI "PID eq <pid>"`（或 `wmic process where processid=<pid> get name,executablepath`）；linux：`ps -fp <pid>` / `lsof -i :31113` | 确认为哪个软件占用（常见：其它客户端、代理、安全软件、端口转发工具） |
| 4 | 处置端口冲突 | 结束冲突进程（windows `taskkill /PID <pid> /F`；linux `kill <pid>`），或让 Agent 换到下一个未占用候选口后重启 Agent | Agent 成功绑定端口并监听 |
| 5 | 复测 | `aTrust 场景重新登录接入` | Agent 通道恢复、可正常接入=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 08 aTrust 无法连接终端 Agent：Agent 启动失败，权限不足或被安全软件限制

- 阶段：阶段一：Agent 通道
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `(拒绝访问|权限不足|permission denied|EACCES)`
  - `(vECAgent|CSAgent|Agent).{0,40}(access ?denied)`
  - `(security|杀毒|安全软件|AV|EDR|HIPS|firewall).*(block|拦截|阻止|kill|杀掉)`
  - `(vECAgent|CSAgent).*(被结束|terminated by (security|av|edr|hips))`
- 处置：以管理员/root 权限运行 Agent；在安全软件（杀毒/EDR/HIPS）中把 Agent 目录与进程加入信任/白名单，并放行其监听端口。**结合系统日志确认拦截来源**（Windows 安全/应用日志、linux `system.log`/`dmesg`）。判据：Agent 进程启动即退出 / 日志报权限或被杀。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认是权限/被杀而非缺库或 OOM** | 查 Agent 启动日志：`access denied`/`permission denied`/被安全软件结束（非缺失 DLL/so、非 OOM） | 报权限或被杀=本候选；报缺依赖库=改查候选 09；报 OOM/崩溃=改查候选 10 |
| 2 | **结合系统日志定位拦截来源** | windows 事件查看器→Windows 日志→安全(4688/4672)/应用(1000/1001)；linux `grep -iE "segfault\|killed\|denied\|avc\|apparmor" <system.log>`、`dmesg \| tail` | 系统日志出现权限拒绝/安全软件拦截记录=印证本候选 |
| 3 | 提权启动 | windows 以管理员身份运行 Agent/客户端；linux `sudo` 启动 | 提权后可启动=印证权限不足 |
| 4 | 安全软件放行 | `在杀毒/EDR/HIPS 将 Agent 安装目录与进程加入信任白名单，放行监听端口` | 不再被拦截 |
| 5 | 复测 | `启动 Agent 后在 aTrust 场景重新登录` | Agent 常驻监听、aTrust 可接入=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 09 aTrust 无法连接终端 Agent：Agent 启动失败，缺乏依赖库 / 内存不足

- 阶段：阶段一：Agent 通道
- 依赖日志：client_log, system_log
- 适用端：全部支持端
- 日志锚点：
  - `(missing|not found|cannot (open|load)|找不到|缺少).*(\.dll|\.so|依赖库|dependency)`
  - `(error while loading shared libraries|DLL load failed|side-by-side).*`
  - `(Library|dependency).*(missing|not found)`
  - `(start|启动|load|加载).{0,40}(out of memory|Cannot allocate memory|无法分配内存|内存不足|ENOMEM)`
- 处置：先按系统日志区分是「缺依赖库」还是「内存不足（启动时申请内存失败）」：缺库则补齐运行库（windows VC++/系统组件、linux 对应 so 包）；启动即内存不足则排查内存占用并释放（关闭占内存程序/扩容）。判据：启动即报缺失 DLL/so 或 ENOMEM，而非权限或被拦截，也不是运行中被 OOM 强杀（那是候选 10）。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认是缺库/内存不足而非权限** | 查 Agent 启动日志：`missing .dll/.so`/`error while loading shared libraries`/`Cannot allocate memory`（非 access denied） | 报缺库或内存不足=本候选；报权限/被杀=回候选 08 |
| 2 | **结合系统日志区分缺库 vs 内存不足** | linux `grep -iE "out of memory\|Cannot allocate\|oom\|segfault" <system.log>`、`dmesg \| tail`；windows 事件查看器→应用(1000/1001)/系统日志 | 出现 ENOMEM/OOM=内存不足分支；出现缺失库报错=缺库分支 |
| 3 | 列出缺失依赖（缺库分支） | linux `ldd <agent二进制> \| grep "not found"`；windows 用 Dependencies/Process Monitor 查缺失 DLL | 得到具体缺失库清单 |
| 4 | 处置（按分支） | `缺库：windows 安装对应 VC++ 运行库并重装完整客户端包、linux 安装缺失 so 对应软件包；内存不足：关闭占内存程序/释放内存后重启 Agent` | 依赖齐全且内存充足 |
| 5 | 复测 | `重启 Agent 后在 aTrust 场景重新登录` | Agent 正常启动监听、aTrust 可接入=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 10 aTrust 无法连接终端 Agent：Agent 进程异常退出（崩溃或内存不足被系统强杀 OOM）

- 阶段：阶段一：Agent 通道
- 依赖日志：client_log, system_log, kernel_log
- 适用端：全部支持端
- 日志锚点：
  - `(crash|崩溃|segfault|SIGSEGV|SIGABRT|access violation|0xc0000005|exception).*`
  - `(oom[- ]?kill|killed process|out of memory: killed|被强杀)`
  - `(vECAgent|CSAgent).*(terminated|killed|异常退出|exit status [^0])`
- 处置：结合系统/内核日志判定是「进程崩溃」还是「OOM 被系统强杀」：崩溃看 core/崩溃栈与事件日志异常码，OOM 看 `dmesg`/`system.log` 的 oom-killer 记录与当时内存占用；分别按崩溃与内存不足处置。判据：Agent 进程非正常退出（非启动时报缺库/权限）。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认进程是崩溃还是被 OOM 强杀** | linux `dmesg \| grep -iE "oom\|killed process"`、`grep -iE "segfault\|oom\|killed" <system.log>`；windows 事件查看器→应用日志 1000(崩溃)/1001(WER)；systemd 看 `systemctl status <agent>` 的 exit code | 出现 oom-killer/Killed process=OOM 分支；出现 segfault/异常码/崩溃栈=崩溃分支 |
| 2 | 取证崩溃现场（崩溃分支） | linux `coredumpctl list`/`coredumpctl info <agent>` 看崩溃栈；windows 看 WER report 与 .dmp（`%LOCALAPPDATA%\CrashDumps`） | 得到崩溃函数/模块，判断是自身缺陷还是外部注入 |
| 3 | 核查内存（OOM 分支） | linux `free -m`、`grep -i oom <system.log>` 看当时可用内存与占用大户（`ps aux --sort=-%mem \| head`）；windows 任务管理器/资源监视器看提交内存 | 可用内存不足/某进程吃满=OOM 根因 |
| 4 | 处置（按分支） | `OOM：释放内存、限制占内存大户或扩容后重启 Agent；崩溃：升级/回滚 Agent 版本并收集 .dmp/崩溃栈反馈研发` | Agent 稳定运行不再异常退出 |
| 5 | 复测 | `观察 Agent 进程持续存活后在 aTrust 场景重新登录` | Agent 常驻不崩溃、aTrust 可接入=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。


