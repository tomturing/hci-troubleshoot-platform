# browser-login（§3.24 / §3.23 / §3.25（索引 #46））候选根因目录

本文档是该业务候选根因的权威清单，按编号、日志锚点、支持条件与反证核对本案证据。

### 01 本地 Agent 未监听（窗口端口未占用 / web 服务未起来）

- 阶段：阶段一：探活
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `(InitMongoose|RunWebServer|listen port).*(fail|error|not start)`
  - `(vdi_webui_agent|vECAgent|CSAgent).*(listen|启动).*(失败|fail)`
  - `(connect|连接).*(127\.0\.0\.1).*(refused|失败)`
- 处置：确认 Agent 进程活着并监听；windows 按 53430+11n 扫 7 个候选口，linux 直接查 31113。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **先查 Agent 是否监听** | windows 扫 `53430+11n` 七个候选口；linux `ss -lntp \| grep 31113` | 无监听=Agent 没起来（本候选） |
| 2 | 查进程存活 | `Get-Process` / `ps -ef \| grep` 确认 Agent 进程 | 进程不在=根因 |
| 3 | 启动 Agent | `启动或重装 Agent` | 端口在监听 |
| 4 | 复测 | `浏览器重新登录` | 可正常联动=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 02 windows COM 组件注册损坏（CLSIDFromProgID failed）

- 阶段：阶段二：Agent 处理
- 依赖日志：client_log
- 适用端：windows
- 日志锚点：
  - `CLSIDFromProgID\(CSClientManagerPrjVDI\.CSClientManager\.1\) failed`
  - `CLSIDFromProgID.*failed`
- 处置：修复或重装客户端以恢复 COM 注册（`CSClientManager`）。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **查 COM 注册** | windows 确认 `CSClientManager` COM 组件是否注册成功 | 注册失败=根因（本候选） |
| 2 | 修复或重装客户端 | `重装客户端以恢复 COM 注册` | COM 可用 |
| 3 | 验证联动 | `浏览器重新登录验证` | 可正常联动=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 03 Agent 判断客户端进程已存在而不重启（网络恢复后无法登录）

- 阶段：阶段三：拉起客户端
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `(client|客户端).*process.*(exist|已存在).*(not restart|不重启|skip restart)`
  - `(网络恢复|network recover).*(无法登录|login fail)`
- 处置：替换客户端文件（Q2026010500785），或手动结束客户端进程后重试。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认现象 | `确认卡住/报错（Q2026010500785）` | 符合=本候选 |
| 2 | 替换客户端文件 | `替换客户端文件` | 已替换 |
| 3 | 或结束进程重试 | `手动结束客户端进程后重试` | 可继续 |
| 4 | 复测 | `浏览器重新登录` | 可正常联动=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 04 客户端进程不走代理（浏览器可解析域名，后台进程不行）

- 阶段：阶段四：代理路径
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `(resolve|解析).*(domain|域名).*(fail|失败)`
  - `(proxy|代理).*(not|未).*(system|系统级)`
  - `浏览器.*(能|可以).*(正常|开网页).*客户端.*(不行|失败)`
- 处置：让代理软件做系统级流量代理，或写 `/etc/hosts`（历史案例）。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **做系统级代理或写 hosts** | 让代理软件做系统级流量代理，或写 `/etc/hosts` 指向 VDC | 应用层代理不生效=本候选 |
| 2 | 写入 hosts 验证 | `/etc/hosts` 加 VDC 域名解析后重试 | 可连通 |
| 3 | 复测 | `浏览器重新登录` | 可正常联动=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 05 aTrust 场景客户端仍尝试直连（应走代理）

- 阶段：阶段四：代理路径
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `aTrust.*(直连|direct).*(fail|失败)`
  - `(替代|替换).*rvlsession`
  - `(单终端|single terminal).*(登录不上|login fail).*aTrust`
- 处置：替换 `rvlsession.exe` 为强制走代理的版本（Q2025122800122）。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认走代理版本 | 确认 `rvlsession.exe` 是否为强制走代理版本（Q2025122800122） | 不是=本候选 |
| 2 | 替换文件 | `替换为强制走代理的版本` | 已替换 |
| 3 | 重启后再试 | `重启客户端后重试` | 生效 |
| 4 | 复测 | `浏览器重新登录` | 可正常联动=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 06 token 校验失败 / op 处理异常

- 阶段：阶段二：Agent 处理
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `(token|szSessionHash).*(invalid|expired|校验失败)`
  - `(op|ECAgent).*(error|unknown op|处理失败)`
- 处置：刷新 VDC 页面重新联动（token 一次性）；确认 Agent 版本与 VDC 匹配。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **token 是一次性的** | `刷新 VDC 页面重新联动（旧 token 已失效）` | 命中=本候选 |
| 2 | 确认 Agent 版本 | `确认 Agent 版本与 VDC 匹配` | 不匹配=根因 |
| 3 | 刷新页面重试 | `刷新页面后重新联动` | 可正常联动 |
| 4 | 复测 | `确认无需再刷新` | 稳定=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 07 浏览器无法连接终端 Agent：浏览器 JS 未获本地网络访问权限，无法与本地进程通信

- 阶段：阶段一：探活
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `(local ?network|本地网络|Access Local Network).*(denied|refused|blocked|未授权|未启用|禁止)`
  - `(fetch|WebSocket|XHR|ws://).*(127\.0\.0\.1|localhost).*(failed|refused|被拒|失败)`
  - `(CORS|Private Network Access|PNA).*(block|deny|error|fail)`
- 处置：按浏览器类型赋予「本地网络访问」权限：Chrome/Edge 允许 localhost 本地网络访问、关闭 PNA 拦截；Safari 在「隐私->本地网络」放行；确认用的是受支持的内核浏览器/版本。判据：Agent 端口在监听、进程存活，但**只有网页侧连不上 127.0.0.1**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **先排除 Agent 侧** | windows 扫 `53430+11n` 候选口 / linux `ss -lntp \| grep 31113`，确认 Agent 在监听 | **端口在监听且进程存活** → 问题在浏览器侧（本候选），不是 Agent 没起来 |
| 2 | 确认浏览器本地网络权限 | `Chrome/Edge：设置→隐私与安全→网站设置→本地网络/不安全内容，允许该站点访问 localhost；Safari(mac)：系统设置→隐私与安全性→本地网络，勾选浏览器` | 此前被拦截/未授权=印证本候选 |
| 3 | 确认浏览器类型与版本 | `确认使用受支持的内核浏览器（chrome 内核）与版本，避免受限的旧版/内嵌浏览器` | 非受支持浏览器=换浏览器后复测 |
| 4 | 复测 | `重新打开 VDC 页面触发本地 Agent 联动` | 网页能连上 Agent、可拉起客户端=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 08 浏览器无法连接终端 Agent：Agent 监听端口被其它进程占用

- 阶段：阶段一：探活
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `(listen|bind).*(port).*(in ?use|already|被占用|占用|EADDRINUSE)`
  - `(53430|31113).*(bind|listen).*(fail|error|occupied)`
- 处置：先定位是哪个端口、被哪个进程占用（netstat/ss 按端口查 PID，再按 PID 反查进程名），确认占用者不是 Agent；处置：结束冲突进程，或让 Agent 改用未占用口（windows 53430+11n 共 7 个候选可避让；linux 固定 31113 需腾出）。判据：Agent 进程在跑但绑定端口失败 / 端口被他人占用。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **查是哪个端口、被哪个进程占用** | windows：`netstat -ano \| findstr LISTENING \| findstr 53430`（53430+11n 逐个试），取最后一列 PID；linux：`ss -lntp \| grep 31113`（或 `netstat -lntp \| grep 31113`），取 pid/进程名 | 拿到**监听该端口的 PID**；占用者不是 Agent = 本候选 |
| 2 | 按 PID 反查占用进程名 | windows：`tasklist /FI "PID eq <pid>"`（或 `wmic process where processid=<pid> get name,executablepath`）；linux：`ps -fp <pid>` / `lsof -i :31113` | 确认为哪个软件占用（常见：其它客户端、代理、安全软件、端口转发工具） |
| 3 | 处置端口冲突 | 结束冲突进程（windows `taskkill /PID <pid> /F`；linux `kill <pid>`），或让 Agent 换到下一个未占用候选口后重启 Agent | Agent 成功绑定端口，listen/getPID 成功 |
| 4 | 复测 | `浏览器重新登录触发联动` | 网页能连上 Agent=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 09 浏览器无法连接终端 Agent：Agent 启动失败，权限不足或被安全软件限制

- 阶段：阶段一：探活
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `(拒绝访问|权限不足|permission denied|EACCES)`
  - `(vECAgent|CSAgent|vdi_webui_agent|Agent).{0,40}(access ?denied)`
  - `(security|杀毒|安全软件|AV|EDR|HIPS|firewall).*(block|拦截|阻止|kill|杀掉)`
  - `(vECAgent|CSAgent|vdi_webui_agent).*(被结束|terminated by (security|av|edr|hips))`
- 处置：以管理员/root 权限运行 Agent；在安全软件（杀毒/EDR/HIPS）中把 Agent 目录与进程加入信任/白名单，并放行其监听端口。**结合系统日志确认拦截来源**（Windows 安全/应用日志、linux `system.log`/`dmesg`）。判据：Agent 进程启动即退出 / 日志报权限或被杀。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认是权限/被杀而非缺库或 OOM** | 查 Agent 启动日志：`access denied`/`permission denied`/被安全软件结束（非缺失 DLL/so、非 OOM） | 报权限或被杀=本候选；报缺依赖库=改查候选 10；报 OOM/崩溃=改查候选 11 |
| 2 | **结合系统日志定位拦截来源** | windows 事件查看器→Windows 日志→安全(4688/4672)/应用(1000/1001)；linux `grep -iE "segfault\|killed\|denied\|avc\|apparmor" <system.log>`、`dmesg \| tail` | 系统日志出现权限拒绝/安全软件拦截记录=印证本候选 |
| 3 | 提权启动 | windows 以管理员身份运行 Agent/客户端；linux `sudo` 启动 | 提权后可启动=印证权限不足 |
| 4 | 安全软件放行 | `在杀毒/EDR/HIPS 将 Agent 安装目录与进程加入信任白名单，放行监听端口` | 不再被拦截 |
| 5 | 复测 | `启动 Agent 后浏览器重新登录` | Agent 常驻监听、网页可联动=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 10 浏览器无法连接终端 Agent：Agent 启动失败，缺乏依赖库 / 内存不足

- 阶段：阶段一：探活
- 依赖日志：client_log, system_log
- 适用端：全部支持端
- 日志锚点：
  - `(missing|not found|cannot (open|load)|找不到|缺少).*(\.dll|\.so|依赖库|dependency)`
  - `(error while loading shared libraries|DLL load failed|side-by-side).*`
  - `(Library|dependency).*(missing|not found)`
  - `(start|启动|load|加载).{0,40}(out of memory|Cannot allocate memory|无法分配内存|内存不足|ENOMEM)`
- 处置：先按系统日志区分是「缺依赖库」还是「内存不足（启动时申请内存失败）」：缺库则补齐运行库（windows VC++/系统组件、linux 对应 so 包）；启动即内存不足则排查内存占用并释放（关闭占内存程序/扩容）。判据：启动即报缺失 DLL/so 或 ENOMEM，而非权限或被拦截，也不是运行中被 OOM 强杀（那是候选 11）。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认是缺库/内存不足而非权限** | 查 Agent 启动日志：`missing .dll/.so`/`error while loading shared libraries`/`Cannot allocate memory`（非 access denied） | 报缺库或内存不足=本候选；报权限/被杀=回候选 09 |
| 2 | **结合系统日志区分缺库 vs 内存不足** | linux `grep -iE "out of memory\|Cannot allocate\|oom\|segfault" <system.log>`、`dmesg \| tail`；windows 事件查看器→应用(1000/1001)/系统日志 | 出现 ENOMEM/OOM=内存不足分支；出现缺失库报错=缺库分支 |
| 3 | 列出缺失依赖（缺库分支） | linux `ldd <agent二进制> \| grep "not found"`；windows 用 Dependencies/Process Monitor 查缺失 DLL | 得到具体缺失库清单 |
| 4 | 处置（按分支） | `缺库：windows 安装对应 VC++ 运行库并重装完整客户端包、linux 安装缺失 so 对应软件包；内存不足：关闭占内存程序/释放内存后重启 Agent` | 依赖齐全且内存充足 |
| 5 | 复测 | `重启 Agent 后浏览器重新登录` | Agent 正常启动监听、网页可联动=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 11 浏览器无法连接终端 Agent：Agent 进程异常退出（崩溃或内存不足被系统强杀 OOM）

- 阶段：阶段一：探活
- 依赖日志：client_log, system_log, kernel_log
- 适用端：全部支持端
- 日志锚点：
  - `(crash|崩溃|segfault|SIGSEGV|SIGABRT|access violation|0xc0000005|exception).*`
  - `(oom[- ]?kill|killed process|out of memory: killed|被强杀)`
  - `(vECAgent|CSAgent|vdi_webui_agent).*(terminated|killed|异常退出|exit status [^0])`
- 处置：结合系统/内核日志判定是「进程崩溃」还是「OOM 被系统强杀」：崩溃看 core/崩溃栈与事件日志异常码，OOM 看 `dmesg`/`system.log` 的 oom-killer 记录与当时内存占用；分别按崩溃与内存不足处置。判据：Agent 进程非正常退出（非启动时报缺库/权限）。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认进程是崩溃还是被 OOM 强杀** | linux `dmesg \| grep -iE "oom\|killed process"`、`grep -iE "segfault\|oom\|killed" <system.log>`；windows 事件查看器→应用日志 1000(崩溃)/1001(WER)；systemd 看 `systemctl status <agent>` 的 exit code | 出现 oom-killer/Killed process=OOM 分支；出现 segfault/异常码/崩溃栈=崩溃分支 |
| 2 | 取证崩溃现场（崩溃分支） | linux `coredumpctl list`/`coredumpctl info <agent>` 看崩溃栈；windows 看 WER report 与 .dmp（`%LOCALAPPDATA%\CrashDumps`） | 得到崩溃函数/模块，判断是自身缺陷还是外部注入 |
| 3 | 核查内存（OOM 分支） | linux `free -m`、`grep -i oom <system.log>` 看当时可用内存与占用大户（`ps aux --sort=-%mem \| head`）；windows 任务管理器/资源监视器看提交内存 | 可用内存不足/某进程吃满=OOM 根因 |
| 4 | 处置（按分支） | `OOM：释放内存、限制占内存大户或扩容后重启 Agent；崩溃：升级/回滚 Agent 版本并收集 .dmp/崩溃栈反馈研发` | Agent 稳定运行不再异常退出 |
| 5 | 复测 | `观察 Agent 进程持续存活后浏览器重新登录` | Agent 常驻不崩溃、网页可联动=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。


