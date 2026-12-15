# vdi-agent-conflict（§4.13）候选根因目录

本文档是该业务候选根因的权威清单，按编号、日志锚点、支持条件与反证核对本案证据。

### 01 缺少依赖或运行环境不满足第三方软件要求

- 阶段：阶段零：现象与体检
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `Failed to CreateProcess\(\S+\),error code = (\d+|%[0-9]*[dul])\.`
  - `CreateProcess\(\S+\) successful,PID = (\d+|%[0-9]*d)\.`
  - `Failed to OpenProcessToken,error code = (\d+|%[0-9]*[dul])\.`
  - `Failed to OpenProcess\(process id = (\d+|%[0-9]*d)\),error code = (\d+|%[0-9]*[dul])\.`
- 处置：**先把归因从 VDI 挪开**：现象是第三方软件自身异常时，第一步应验证「不接 VDI、本地跑」是否也异常。若本地正常再回来查 VDI；若本地也异常，本 SKILL 到此为止。VDI 侧能看到的仅是 `VDInit` 拉起进程的结果：`CreateProcess(%s) successful,PID = %04d.` 成功 / `Failed to CreateProcess(%s),error code = %u.` 失败。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **先把归因从 VDI 挪开** | `同一第三方软件在**不接 VDI 的本地机**上跑，看是否也异常` | 本地也异常=**与 VDI 无关**，本技能到此为止（本候选） |
| 2 | 本地正常再回来查 VDI | `本地正常才进 VDI 侧排查` | 确认 VDI 相关性 |
| 3 | 查 VDI 拉起结果 | 虚拟机 `grep -iE "CreateProcess\(%s\) successful\|Failed to CreateProcess" <vdinit 日志>` | `successful`=已拉起（问题在软件自身） |
| 4 | 按结论处置 | `本地异常→转第三方软件排障；本地正常→进 02` | 归因明确=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 02 停 agent 后仍异常（agent 无关）

- 阶段：阶段一：三步二分
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `Terminate process\(\S+\) success`
  - `Failed to Terminate process\(\S+\),error code = (\d+|%[0-9]*[dlu])`
  - `VM_PARENT do not need InstallHooks`
- 处置：**三步二分法第一步：停掉 `vdinit`/`vdshell` 再复现**。停完仍异常 → **与 VDI agent 无关**，转第三方软件自身排障。VDI 侧对应痕迹：`Terminate process(%s) success` / `Failed to Terminate process(%s),error code = %u`。注意 `VM_PARENT do not need InstallHooks` 表示**当前进程是父进程环境，本来就不装钩子**，别把它当注入失败。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **三步二分法第一步** | 停掉 `vdinit`/`vdshell` 进程后复现问题 | 仍异常=**与 VDI agent 无关**（本候选） |
| 2 | 查停进程痕迹 | `grep -iE "Terminate process\(%s\) success\|Failed to Terminate process" <vdinit 日志>` | 拿到停进程结果 |
| 3 | 按结论分流 | `仍异常→第三方软件排障；恢复正常→进 03` | 归因明确=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 03 停 agent 后恢复正常（agent 相关）

- 阶段：阶段一：三步二分
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `Load And Init Plugins`
  - `vdinit plugin \(name:\S+\) push back`
  - `loadinitplugins:(\d+|%[0-9]*[dlu])`
- 处置：**停 agent 后恢复 → 确认为 VDI 相关**，进入二、三步缩小到具体模块。此时按 `vdinit` 的插件加载顺序排查：`Load And Init Plugins` → `vdinit plugin (name:%s) push back`（逐个入列）→ `loadinitplugins:%lu`（数）。**逐个禁用插件再复现**，命中哪个插件即定位到模块。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **三步第二步：按插件顺序排查** | `grep -iE "Load And Init Plugins\|vdinit plugin \(name:%s\) push back\|loadinitplugins:" <vdinit 日志>` | 拿到插件加载顺序与总数（本候选） |
| 2 | 逐个禁用插件复现 | `按加载顺序逐个禁用插件后复现` | 命中哪个插件=定位到模块 |
| 3 | 定位到模块 | `对命中的插件模块深入排查` | 模块已定位 |
| 4 | 修复后复测 | `按模块结论修复后复测` | 异常消失=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 04 UAC / AppLocker / 杀软拦截 agent 组件导致软件异常

- 阶段：阶段二：权限类
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `Failed to OpenProcessToken,error code = (\d+|%[0-9]*[dul])\.`
  - `Failed to DuplicateTokenEx,error code = (\d+|%[0-9]*[dul])\.`
  - `Failed to CreateProcess\(\S+\),error code = 5\.`
- 处置：**权限类故障的错误码高度集中**：`error code = 5`（拒绝访问）出现在 `Failed to CreateProcess` / `Failed to OpenProcess` / `Failed to OpenProcessToken` / `Failed to DuplicateTokenEx` 任一，即被 UAC / AppLocker / 杀软拦截。**这是「注入链路起不来」与「杀软误杀」的分界**——先排权限再排冲突。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **查 error code = 5 集中出现** | `grep -iE "Failed to (CreateProcess\|OpenProcess\|OpenProcessToken\|DuplicateTokenEx).*error code = 5" <vdinit 日志>` | 任一命中=被 UAC/AppLocker/杀软拦截（本候选，注入链路起不来的最常见形态） |
| 2 | 定位拦截方 | `查 UAC 设置、AppLocker 策略、杀软/EDR 拦截日志` | 定位到具体拦截方 |
| 3 | 加白或放宽 | `按客户安全基线给相关程序加白/放宽策略` | 不再 error code 5 |
| 4 | 复测 | `重新登录复现验证` | 异常消失=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 05 agent 注入/钩子与第三方软件冲突（输入法/截图/录屏/杀软自保护）

- 阶段：阶段三：注入类
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `Load  hookdll failed, error code = (\d+|%[0-9]*[dlu])\.`
  - `Get SetHooks address failed, error code = (\d+|%[0-9]*[dlu])\.`
  - `Call SetHooks function failed, error code = (\d+|%[0-9]*[dlu])`
  - `disallowed key!`
- 处置：**注入的真实三步在 `HookInstaller.cpp`，任一步失败即钩子没装上**：
① `Load  hookdll failed, error code = %u.`（**`Load` 后有两个空格，源码原样**）
② `Get SetHooks address failed, error code = %u.`
③ `Call SetHooks function failed, error code = %u`
**①②失败多半是杀软隔离了 hookdll；③失败是目标进程拒绝**。`disallowed key!` 是键值白名单拦截。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **按注入三步定位** | `grep -iE "Load  hookdll failed\|Get SetHooks address failed\|Call SetHooks function failed" <日志>`（**`Load` 后是两个空格，源码原样**） | 任一步失败=钩子没装上（本候选） |
| 2 | 按失败步定性 | `① DLL 加载失败→文件缺失/权限 ② 取地址失败→导出名不匹配 ③ 调 SetHooks 失败→注入被拦` | 明确失败类型 |
| 3 | 按类型修复 | `补 DLL/对齐导出名/解除注入拦截` | 三步全过 |
| 4 | 复测 | `重新登录验证` | 钩子生效=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 06 渲染/D3D 相关（DLL 加载顺序与图形库冲突）

- 阶段：阶段三：渲染类
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `Load  hookdll failed, error code = (\d+|%[0-9]*[dlu])\.`
  - `Call SetHooks function failed, error code = (\d+|%[0-9]*[dlu])`
  - `mmrconfig`
- 处置：**渲染冲突要先区分是「钩子没装」还是「装了但不兼容」**：钩子未装看 `Load  hookdll failed` / `Call SetHooks function failed`；装了仍花屏/崩溃则按图形库排查，`mmrconfig`（多媒体重定向配置）是相关开关。**DLL 加载顺序类冲突没有独立日志**，只能靠二分（禁插件）验证。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **先分清「钩子没装」还是「装了不兼容」** | `未装看 05 的三条锚点；装了仍花屏/崩溃=图形库不兼容` | 两类处置不同（本候选） |
| 2 | 查 mmrconfig 开关 | 查 `mmrconfig`（多媒体重定向配置）相关开关 | 配置与场景不符=根因 |
| 3 | 靠二分验证 DLL 加载顺序冲突 | `**该类冲突没有独立日志**，只能禁插件二分` | 定位到冲突插件 |
| 4 | 按结论处置 | `调 mmrconfig 或禁用冲突插件` | 画面正常=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 07 Windows「视觉效果」中的 VDI 优化项导致卡顿/闪烁

- 阶段：阶段四：系统优化项
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `IsWow64Process failed, err:(\d+|%[0-9]*[dlu])`
  - `Is not Wow64Process`
  - `loadinitplugins:(\d+|%[0-9]*[dlu])`
- 处置：**这一步没有专属日志**，靠配置项比对（视觉特效/硬件加速开关）。VDI 侧可参考 `vdinit` 的位数判断：`Is not Wow64Process` / `IsWow64Process failed, err:%u`——**32/64 位插件错配也会表现为卡顿**，先按位数对齐再动视觉效果。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **先对齐位数** | `grep -iE "Is not Wow64Process\|IsWow64Process failed" <vdinit 日志>` | **32/64 位插件错配也会表现为卡顿**，先对齐再动视觉效果（本候选） |
| 2 | 再比对配置项 | `比对视觉特效/硬件加速开关（**这一步没有专属日志**）` | 配置不一致=根因 |
| 3 | 调整配置 | `对齐系统视觉特效与硬件加速设置` | 配置一致 |
| 4 | 复测 | `复现验证性能` | 卡顿消失=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 08 vdinit / vdshell 插件未加载连带第三方软件表现异常

- 阶段：阶段零：现象与体检
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `Failed to open shell plugin List reg\(\S+\),error code = (\d+|%[0-9]*[dlu])\.`
  - `Failed to EnumKey,error code = (\d+|%[0-9]*[dlu])\.`
  - `Failed to Open HKLM\\\\\S+,error code = (0x%[0-9]*[xX]|0x[0-9a-fA-F]+)\.`
  - `Failed to QueryStringValue\(\S+\),plugin name\(\S+\),error code = (\d+|%[0-9]*[dlu])\.`
  - `Failed to QueryDWORDValue\(\S+\),plugin name\(\S+\),error code = (\d+|%[0-9]*[dlu])\.`
  - `\[plug\]Failed to QueryDWORDValue\(\S+\),plugin name\(\S+\),error code = (\d+|%[0-9]*[dlu])\.`
- 处置：**插件没加载有明确的五类注册表失败**（`InitPlugins.cpp`）：打开插件列表键失败 `Failed to open shell plugin List reg(...)`、枚举子键失败 `Failed to EnumKey`、打开具体插件键失败 `Failed to Open HKLM\...`、取字符串/取 DWORD 失败 `Failed to QueryStringValue(...),plugin name(...)` / `Failed to QueryDWORDValue(...),plugin name(...)`。**带 `plugin name(%s)` 的那几条能直接告诉你是哪个插件**，优先看它们。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **按五类注册表失败定位** | `grep -iE "Failed to open shell plugin List reg\|Failed to EnumKey\|Failed to Open HKLM\|Failed to QueryStringValue\|Failed to Query" <vdinit 日志>` | 命中=插件没加载（本候选，`InitPlugins.cpp` 五类） |
| 2 | 按命中断点处置 | `键不存在→补键；无权限→修权限；值缺失→补齐` | 定位到具体环节 |
| 3 | 修复后复测 | `重新登录看插件是否加载` | 插件已加载=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 09 复现不稳定导致无法定性

- 阶段：阶段一：三步二分
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `CreateProcess\(\S+\) successful,PID = (\d+|%[0-9]*d)\.`
  - `Load And Init Plugins`
  - `vdinit plugin \(name:\S+\) push back`
- 处置：**三步二分法的前提是稳定复现**。若偶发，先固化环境：固定登录顺序、固定第三方软件版本、固定插件集合（`loadinitplugins:%lu` 应每次相同）。**插件数不一致本身就是线索**（说明加载有竞争）；用 `vdinit plugin (name:%s) push back` 前后对比两次登录的插件集合差异。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **先固化环境** | `固定登录顺序、第三方软件版本、插件集合，让现象稳定复现` | 可稳定复现（本候选，二分前提） |
| 2 | 比对两次插件集合 | `grep -i "vdinit plugin \(name:%s\) push back" <日志>`，比对两次登录；`loadinitplugins:%lu` 应每次相同 | **插件数不一致本身就是线索**（加载有竞争） |
| 3 | 定位差异插件 | `对比两次集合差异` | 定位到竞争插件 |
| 4 | 按结论处置 | `按差异插件结论修复后复测` | 可稳定复现并定位=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。


