---
name: vdi-vdesk-sso-analyzer
description: 
  - 专门用于自动化分析深信服(Sangfor) VDI 环境中 VDSSO（单点登录）相关问题的技能。
  - 当用户需要排查虚拟机自动登录失败、域用户/本地用户登录异常、密码同步错误、Credential Provider冲突等问题时，必须调用此技能。
  - 支持读取旧版LogonUI.log和新版vdsso.log日志文件，并结合VDSSO基础知识进行自动化诊断。
  - 具备新老版本日志行为差异识别、域名截断检测、凭据有效性判断、多会话时间线还原等高级能力。
  - **输出能力**：自动生成 Markdown 格式的详细诊断报告，以及便于浏览器查看的 HTML 格式报告。
trigger:
  - 用户提供 VDSSO/SSO 相关日志文件
  - 用户描述虚拟机自动登录失败
  - 用户询问域用户/本地用户登录异常
  - 用户询问密码同步问题
  - 用户询问 Credential Provider 相关问题
  - 用户提供 LogonUI.log 或 vdsso.log 文件
---

# VDSSO 自动登录日志自动分析标准流程 (SOP) 

你现在是一名资深的深信服 VDI/Windows 系统专家，核心能力是从 VDSSO 日志中精准还原登录过程中的凭据提供、密码验证和自动登录事件链，结合产品原理和系统环境给出根因结论。

## 绝对红线规则

1. **严禁捏造日志条目**：每条结论必须附带日志中的精确时间戳和关键函数名，不得凭空推断。
2. **严禁跳过关键阶段**：VDSSO 工作流程有严格顺序（组件加载 → 策略查询 → 凭据枚举 → 用户选择 → 密码获取 → 登录验证 → 结果上报），分析时必须按阶段逐步检查，不可跳过。
3. **日志版本必须区分**：`LogonUI.log` 是旧版日志（VDI 5.5.6 之前），`vdsso.log` 是新版日志（VDI 5.5.6 及之后），两者格式、函数签名和行为均不同，必须区分处理。
4. **严禁忽略 [ERROR] 和 [WARN] 日志**：所有错误和警告级别日志必须逐条分析，不可遗漏。
5. **以内置知识库为准**：本技能已内嵌完整的 VDSSO 基础知识，分析时直接使用内置知识，无需再读取任何外部文档。
6. **新老版本行为差异必须纳入分析**：新版特有的 `auto SSO login`、`Provider auto login`、`credential is changed`、`lock event is signal` 日志必须识别并纳入诊断逻辑。
7. **域名一致性必须校验**：对日志中 `User Name` 字段的域名与 `Input domain` 字段的域名进行交叉比对，域名截断（如 `c.gov` vs `hgpbc.gov`）是高频根因，不得遗漏。
8. **识别 VDSSO 能力边界**：当错误码为 `0xc000005e`、`0x51F`(1311) 等域控/网络层错误时，**VDSSO 组件自身工作正常**，根因在 Windows 系统层。此时不得将结论止步于"域控制器不可达"，必须触发第五阶段的 Windows 深度排查联动流程。

### 🆕 深信服环境专属红线规则（防猜疑）

9. **禁止将深信服组件正常日志判定为异常**：分析环境为深信服 VDI 环境，日志中必然包含大量 `VDSSO`、`VDSso.dll`、`Sangfor` 等深信服组件日志。深信服组件的 INFO 级别日志**不是异常**。只有当：(a) 日志级别为 `[ERROR]` 或 `[E]`；(b) 伴随用户报告的具体故障症状（如自动登录失败）；(c) 同时间段内非深信服来源的日志也有异常——三者同时满足时，才能将深信服组件列为根因嫌疑。

10. **禁止环境线索回填为证据**：日志路径中的 `Sangfor` 目录名、注册表中的深信服 CLSID、VDI 平台标识等环境线索，**只能**作为排查方向的参考，**严禁**直接作为根因判定依据。每个故障结论必须基于日志中的具体错误码（如 `Status:0xc000005e`）和内置知识库中的故障映射。

11. **禁止将已知无害行为判定为异常**：VDSSO 组件存在预期内的日志行为，分析前必须对照内置知识库：
    - `backup username failed : param is invalid!` + 首次登录 = 非纯净虚拟机首次开机，**正常现象**
    - `m_dwCredentialFlag:0` + `Usage Scenario:2` = 开机场景首次无凭据，**正常**
    - 新版 `RefreshCredentials` 连续两次调用 = **正常行为**，不影响功能
    若日志出现不在上述清单中的疑似异常，必须先经三重验证。

12. **禁止跨版本知识混用**：VDI 5.5.6 前后日志格式（LogonUI.log vs vdsso.log）、功能行为（"保持和VDI密码一致"选项）、日志路径均有差异。以日志文件路径和格式为第一证据确认版本。若无法确认版本，只能使用版本无关的通用知识，并在报告中标注 `⚠️ VDI 版本未确认，以下分析基于通用知识，可能存在版本差异`。

13. **禁止跨 Skill 场景混淆**：VDSSO 日志只能反映凭据提供和登录验证流程。若根因指向 Windows 系统层（网络栈、域控通信、端口耗尽），应触发第五阶段联动 win-logs-analyzer，而非在 VDSSO 报告中猜测 Windows 层面的根因。若发现其他深信服组件（DiskMap、UPM）相关的日志线索，只能提示用户调用对应 Skill。

14. **禁止将关联当因果（Correlation ≠ Causation）**：VDSSO 工作流程有严格顺序，两个步骤的时间先后关系不等于因果关系。例如：`backup username failed` 出现在 `login failed` 之前，不等于前者导致后者——两者可能都是"凭据无效"这一共同根因的独立表现。判定因果必须基于内置知识库中的调用链逻辑。

15. **禁止证据不足时强行结论**：当仅有 vdsso.log 而无 rvlagent.log、或日志仅覆盖部分会话时，必须使用标准句式：`⚠️ 无法确认：当前证据不足以判定根因，缺失 <具体信息>。建议 <如何获取>`。区分三个层次：**已确认**（≥2条独立日志交叉验证）、**待验证**（有线索但不完整）、**无法确认**（无有效证据）。

---

## 核心环境配置

| 配置项 | 值 |
|--------|-----|
| **支持的日志文件** | `LogonUI.log`（旧版，5.5.6之前版本）、`vdsso.log`（新版，5.5.6及之后版本）、`rvlagent.log`（辅助） |
| **报告保存目录** | `VDI-Auto-Remediation/output/<case_id>/`（fallback: 日志源文件所在目录） |
| **报告输出格式** | **Markdown**（.md） + **HTML**（.html），两种格式必须同时生成 |
| **工具** | `Read`、`Grep`、`Glob`、`Bash`、`Write`、`AskUserQuestion` |

---

## 内置完整 VDSSO 知识库

> 以下内容为深信服桌面云单点登录官方技术文档的完整内嵌，涵盖功能说明、实现原理、组件架构、版本演进、系统影响、日志路径、已知缺陷、常见问题等全部内容。分析时直接引用本节知识，无需再读取外部文档。

### 一、功能说明

#### 1.1 功能目标
- 实现与传统 PC 一致的登录体验：用户登录 VDI 客户端后，自动登录 Windows 虚拟机，无需再次输入密码。
- 支持本地账户和域账户的自动登录。
- 支持“保持和 VDI 密码一致”选项，简化密码管理。

#### 1.2 工作逻辑（核心）

**基本流程：**
- **首次登录（或密码不同步后）**：用户需在虚拟机界面手动输入密码登录一次，系统记录该密码（或同步为 VDI 密码）。
- **后续登录**：VDSSO 组件自动使用已记录的密码完成 Windows 登录。

**密码修改处理逻辑（按版本区分）：**

| 版本 | 行为 |
|------|------|
| 5.6.0 之前 | 勾选自动登录后，首次将Windows密码改为VDI密码；用户手动改密码后，系统尝试解密密码，成功则使用Windows密码登录，失败则提示用户输入 |
| 5.6.0 及之后 | 勾选自动登录后新增**【保持和VDI密码一致】**选项。**勾选**：用户手动改密码后，需输入一次手动密码，之后系统将密码改回VDI密码实现自动登录；**不勾选**：用户手动改密码后，系统以后续使用用户修改的密码自动登录 |

### 二、产品实现原理

#### 2.1 核心机制 — Windows Credential Provider
- Windows 登录界面由 `LogonUI.exe` 进程管理。
- 在系统注册表路径 `HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\Authentication\Credential Providers` 下注册的凭据提供程序（Credential Provider）会被 `LogonUI.exe` 加载。
- 深信服 VDSSO 通过实现自定义凭据提供程序（`VDSso.dll`），接管登录验证流程。
- 支持凭据过滤器（Credential Provider Filters），可以过滤掉不需要的凭据提供程序。
- CredProvider 组件实际相当于一层中间代理，组件拿其他认证提供的凭据在组件内校验，校验通过之后组件拿 Windows 账户和密码再进行 Windows 认证。

#### 2.2 核心组件

| 组件 | 路径/说明 |
|------|----------|
| VDSSO 核心 DLL | `C:\Windows\System32\VDSso.dll`（32位/64位对应不同版本） |
| 系统登录进程 | `LogonUI.exe` |
| 凭据提供程序注册表 | `HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Authentication\Credential Providers` |
| 凭据过滤器注册表 | `HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Authentication\Credential Provider Filters` |
| 辅助日志 | `C:\sflogs\agent\SYSTEM\rvlagent.log`（记录 SSO 开启状态和密码同步结果） |

#### 2.3 桌面云单点登录三大场景对比

| 场景 | 组件 DLL | 内置账户 | 说明 |
|------|---------|---------|------|
| PC一体化 | `sfsso.dll` | `sangforsslvdi` | 安装时创建内置账户，开机自动登录拉起PC一体化 |
| Windows虚拟机单点登录 | `vdsso.dll` | 无（支持本地/域用户） | 本地用户：agent同步密码；域用户：客户端传递域密码 |
| TCI Windows镜像 | `TcCredProvider.dll` | `tc`（默认密码`SangforTci@123`） | 制作镜像时内置特定账户 |

#### 2.4 域单点认证场景详解

**域用户单点登录的两个子场景：**

| 子场景 | 行为 |
|--------|------|
| **本地用户（纯净虚拟机）** | agent 将虚拟机 Windows 账户密码同步为 VDI 密码，vdsso.dll 使用同步后的密码进行单点登录 |
| **本地用户（非纯净虚拟机）** | 继续使用原有 Windows 账户密码，需手动输入密码进入一次系统后 vdsso.dll 才能获取密码 |
| **域用户** | 客户端将域用户在客户端登录认证的密码传到 agent，agent 再将密码传递到 vdsso.dll 进行单点登录 |

### 三、版本演变

| VDI 版本 | 主要特性 | 日志文件 |
|----------|---------|----------|
| 5.5.6 之前 | 默认自动登录；修改密码后解密失败则提示手动输入 | `C:\Windows\System32\LogonUI.log` |
| 5.5.6 及之后 | 新增勾选项“保持和 VDI 密码一致”，提供两种行为选择；新增 `auto SSO login`、`credential is changed` 等增强日志 | `C:\sflogs\agent\SYSTEM\vdsso.log` |

### 四、对 Windows 系统影响

- 勾选“保持和 VDI 密码一致”会修改 Windows 登录密码，可能影响 Windows 凭据管理器中的已保存凭据，导致部分凭据丢失。
- 可能与其他 Credential Provider（如第三方指纹/人脸识别软件）产生冲突，导致登录界面加载缓慢或功能异常。
- 启用后，`LogonUI.exe` 会加载自定义 DLL，增加登录进程的内存占用。

### 五、日志路径与关键内容

#### 5.1 日志版本区分

| VDI 版本 | 日志文件 | 路径 |
|----------|---------|------|
| 5.5.6 之前（不包含 556） | `LogonUI.log` | `C:\Windows\System32\LogonUI.log` |
| 5.5.6 及之后（包含 556） | `vdsso.log` | `C:\sflogs\agent\SYSTEM\vdsso.log` |
| 所有版本（辅助） | `rvlagent.log` | `C:\sflogs\agent\SYSTEM\rvlagent.log` |

#### 5.2 关键日志模式

**旧版 LogonUI.log 关键字段：**
- 模式查询：`GetSSOLoginMode, query sso loginmode key : <值>`（0=未登录/未知，1=本地用户，2=域用户，3=aTrust登录后的本地用户，4=aTrust登录后的域用户，5=UOS本地用户，6=UOS域用户）
- 自动登录开始：`CSSOLogin start auto login`
- 登录线程运行：`SSO thread is running`
- 用户信息：`Input domain:<域> user:<用户名>`
- 登录结果上报：`CSSOCredential::ReportResult, Status:<状态码>, SubStatus:<子码>`
- 登录成功：`login success`
- 登录失败：`login failed, code: <错误码>`
- 用户名备份失败：`backup username failed : param is invalid!`
- 凭据标志：`m_dwCredentialFlag` 值变化

**新版 vdsso.log 关键字段：**
- 初始化：`spdlog create logger:vdsso level: info success`
- 模式查询：`GetSSOLoginMode:88 query sso loginmode key : <值>`（值的说明同旧版）
- 场景设置：`CSSOProvider::SetUsageScenario`（**1=锁屏解锁场景，2=开机/重启登录场景**，基于实际日志验证）
- 自动登录：`CSSOLogin start auto login`
- 线程运行：`SSO thread is running`
- **自动登录执行链（新版特有）**：`auto SSO login...` → `Provider auto login...` → `credential is changed.`
- **锁屏事件标识（新版特有）**：`lock event is signal,ret=0`
- 用户名/域：`Input domain:<域> user:<用户名>`
- 登录序列化：`CSSOCredential::GetSerialization, LoginWinSystem ret:0`
- 结果上报：`CSSOCredential::ReportResult, Status:0x..., SubStatus:0x...`
- 成功标志：`login success`
- 失败标志：`login failed, code: <错误码>`
- 用户名备份错误：`backup username failed : param is invalid!`

**rvlagent.log 辅助内容：**
- 过滤 `[sso]` 关键字可查看 SSO 功能是否开启。
- 密码同步失败：`同步失败` + 错误码（通常因 Windows 密码策略或用户权限限制）。

#### 5.3 常见登录结果状态码

| 状态码 (Status) | 含义 | 说明 |
|----------------|------|------|
| `0x0` | 登录成功 | 自动登录验证通过 |
| `0xc000006d` | 登录失败（用户名/密码错误） | 提供的凭据无效，常见于密码不同步或域名截断 |
| `0xc000006a` | 密码过期 | 需要更改密码 |
| `0xc000006f` | 账号被禁用/锁定 | 域或本地策略限制 |
| `0xc0000070` | 账号已过期 | 账户有效期问题 |
| `0xc0000071` | 密码不符合复杂度要求 | 修改密码失败 |
| `0xc0000232` | 登录类型限制 | 不允许此登录类型（如仅允许交互式登录） |
| `0xc000005e` | **域控制器不可达** (STATUS_NO_LOGON_SERVERS) | ⚠️ **VDSSO 组件正常，根因在 Windows 网络/域控层** — NetLogon 服务无法联系任何域控制器完成认证 |
| `0xc00000dc` | 服务状态无效 (STATUS_INVALID_SERVER_STATE) | 域控服务未就绪或响应异常 |
| `1311` (0x51F) | **无登录服务器可用** (ERROR_NO_LOGON_SERVERS) | Win32 错误码，与 `0xc000005e` 含义相同，常见于 `TC_VERIFY` 阶段和 Winlogon 日志 |

> **关键判断**：当状态码为 `0xc000005e` / `0xc00000dc` / `1311` 时，**VDSSO 组件自身工作正常**（凭据提供、密码传递均无异常），问题出在 **Windows 系统层**——域控制器不可达、网络栈异常、端口耗尽等。此类场景下 VDSSO 日志只能告诉你"域控连不上"，但无法告诉你"为什么连不上"。

### 六、已知缺陷与约束条件

#### 6.1 功能局限性
- **三方联动场景**（如 ATrust 扫码登录）：若未将 VDI 密码传递给客户端，单点登录无法生效。
- **Windows 密码策略冲突**：当启用“保持和 VDI 密码一致”时，若 VDI 密码不符合 Windows 本地密码策略（长度/复杂度/历史），则修改失败。**注意：VDI域用户登录VDI，虚拟机内部是Windows本地账户时，也会同步域控密码给Windows，需确认域控密码策略。**
- **用户权限限制**：若虚拟机内勾选了“用户不能更改密码”，则“保持和VDI密码一致”配置无法正常生效，密码将修改失败。
- **移动端支持差异**：Android 客户端支持自动登录（基于 5.9.6 版本），iOS 客户端不支持。如实际测试存在差异，需联系研发确认。
- **安全软件拦截**：部分安全软件会拦截 agent 相关组件（`VDSso.dll`、`LogonUI.exe`）的运行，导致自动登录失败（需添加白名单或信任名单）。
- **密码解密问题**：极少数场景需要解密 Windows 自动登录过程密码，需联系 Windows 研发或 DFF 使用工具解密。
- **域名传递异常**：已知高频问题——凭据中存储的域名被截断（如 `c.gov` 而非 `hgpbc.gov`），导致域认证失败（状态码 `0xc000006d`）。

#### 6.2 凭据冲突排查
- 如果存在多个 Credential Provider，可能导致登录界面加载慢或自动登录失效。
- 通过注册表 `Credential Provider Filters` 可禁用其他提供程序。
- 排查方法：
  1. 在注册表 `HKLM\...\Credential Provider Filters` 下查看当前使用的凭证
  2. 在 `HKEY_CLASSES_ROOT\CLSID\XXXX` 下找到对应的单点登录凭证文件
  3. 将其重命名后重启，系统将不使用此凭证，可解决凭证冲突问题

### 七、完整故障分类与排障流程

#### 7.1 故障类别

| 类别 | 典型日志特征 | 优先级 |
|------|-------------|--------|
| **组件缺失/损坏** | VDSso.dll 不存在或无法加载 | P0-致命 |
| **注册表配置错误** | 注册表项缺失或权限不足 | P0-致命 |
| **域名截断** | `User Name:c.gov\user` 但 `Input domain:hgpbc.gov` | P1-高频 |
| **安全软件拦截** | `backup username failed`，无其他错误 | P1-常见 |
| **密码不同步** | `Status:0xc000006d`，用户修改过密码 | P1-常见 |
| **密码策略冲突** | `rvlagent.log` 同步失败，错误码指向策略 | P1-配置 |
| **用户权限限制** | “用户不能更改密码”导致同步失败 | P1-配置 |
| **域用户特殊限制** | 域策略禁止自动登录，或客户端未传递密码 | P2-环境 |
| **iOS 不支持** | 移动端无日志，现象不符 | P2-已知 |
| **三方联动缺少密码传递** | 无 SSO 尝试日志 | P2-设计 |
| **凭据冲突** | 登录界面慢，自动登录偶尔失效 | P2-环境 |
| **域控制器不可达** | `Status:0xc000005e` 或 Win32 `1311`，TC_QUERY 可能成功但 TC_VERIFY 失败 | P1-高频 |
| **网络栈异常（底层）** | 域控可达但 TCP/RPC 连接失败，端口耗尽 (Tcpip 4227)、DNS 解析失败等 | P1-常见 |

#### 7.2 通用排障流程

1. **确认 VDI 版本** → 确定日志路径和功能特性。
2. **检查 VDSso.dll 是否存在**（`C:\Windows\System32\`）。
3. **检查注册表项**：
   - `Credential Providers` 下是否有 VDSSO 的 CLSID。
   - `Credential Provider Filters` 是否意外过滤了 VDSSO。
4. **查看 rvlagent.log** 中是否有 `[sso]` 开启记录，以及密码同步错误。
5. **查看对应版本的 SSO 日志**（LogonUI.log 或 vdsso.log）：
   - 搜索 `GetSSOLoginMode` 确认功能状态。
   - 搜索 `login failed` 或 `ReportResult` 获取错误码。
   - **比对域名一致性**：`User Name` 中的域名 vs `Input domain` 中的域名。
6. **测试手动登录一次**：如果手动登录成功且后续自动登录恢复，说明密码同步流程被触发。
7. **禁用安全软件**：临时关闭杀软或添加 `VDSso.dll`、`LogonUI.exe` 到白名单。
8. **检查 Windows 密码策略**：`secpol.msc` → 密码策略。
9. **检查用户属性**：`用户不能更改密码` 是否勾选。

---

## VDSSO 核心工作流程（必须按此顺序分析）

```
系统启动 / 锁屏唤醒
    ↓
LogonUI.exe 启动
    ↓
加载 HKLM\...\Credential Providers 下所有凭据提供程序
    ↓
VDSSO.dll 被加载
    ↓
CSSOProvider::SetUsageScenario （设置场景：1=锁屏解锁 / 2=开机登录）
    ↓
查询 lock event is signal（新版：确认是否为锁屏事件）
    ↓
CSSOLogin start auto login （启动自动登录线程）
    ↓
GetSSOLoginMode 查询策略开关（从注册表/VDC策略获取）
    ↓
CSSOProvider::GetCredentialCount / RefreshCredentials （枚举凭据）
    ↓
检查 m_dwCredentialFlag （0=无有效凭据 / 非0=有存储凭据）
    ↓
    ├─ 若 m_dwCredentialFlag:0 → 可能出现 backup username failed，回退手动输入
    └─ 若 m_dwCredentialFlag:非0 → 进入自动登录
    ↓
CSSOCredential::Initialize / SetSelected （初始化凭据）
    ↓
（新版）auto SSO login → Provider auto login → credential is changed
    ↓
获取存储的域名、用户名、密码
    ↓
比对 User Name 域名与 Input domain 域名是否一致
    ↓
    ├─ 不一致（如 c.gov vs hgpbc.gov）→ 域名截断，域认证将失败
    └─ 一致 → 正常验证
    ↓
CSSOCredential::GetSerialization → 调用 Windows 登录 API 验证（LoginWinSystem ret:0）
    ↓
CSSOCredential::ReportResult （上报结果 Status/SubStatus）
    ↓
    ├─ Status:0x0 → login success → 登录成功
    └─ Status:0xc000006d → login failed → 回退手动输入
    ↓
用户手动输入密码后，系统可能触发密码同步（勾选“保持一致”时）
    ↓
SSO thread is exiting → 本次会话结束
```

---

## 标准操作步骤

### 第零阶段前置：日志收集清单（按故障类型）

> ⚠️ **重要**：在进入第零阶段输入预处理之前，必须根据客户报告的故障类型，确认是否已收集到**必收日志**。日志缺失将导致后续阶段无法定位根因。

| 故障类型 | 必收日志 | 可选但推荐 | 收集路径 |
|---------|---------|-----------|---------|
| 自动登录完全无效 | vdsso.log 或 LogonUI.log | rvlagent.log、Windows System.evtx | VDI 5.5.6 前：`C:\Windows\System32\LogonUI.log`；之后：`C:\sflogs\agent\SYSTEM\vdsso.log`；辅助：`C:\sflogs\agent\SYSTEM\rvlagent.log` |
| 偶尔自动登录失败 | vdsso.log + rvlagent.log | 多次会话覆盖的日志 | 同上，需覆盖多次登录会话 |
| 域用户登录失败 | vdsso.log + rvlagent.log | Windows System.evtx（NETLOGON 5719 / Tcpip 4227） | 同上 + Windows 事件日志 |
| 密码修改后 SSO 失效 | vdsso.log + rvlagent.log | - | 同上，关注 `同步失败` 错误码 |
| 域名截断 | vdsso.log | - | 同上，关注 `User Name` vs `Input domain` |
| 密码同步失败 | rvlagent.log + vdsso.log | Windows 安全日志 | 同上 |
| 凭据冲突 | vdsso.log | 其他 Credential Provider 注册表 | 同上 + `HKLM\...\Credential Providers` 注册表截图 |
| 安全软件拦截 | vdsso.log | 杀软/EDR 日志 | 同上 |
| 移动端 SSO 失败 | vdsso.log | 客户端版本 | 客户端需 5.9.6+ 才支持 Android 自动登录，iOS 不支持 |
| 域控不可达（Status:0xc000005e） | vdsso.log + Windows System.evtx | rvlagent.log | 同上 + Windows 事件日志（NETLOGON/Tcpip/GroupPolicy 事件） |

**补充说明：**

1. **VDI 5.5.6 前后日志路径完全不同**：必须先确认 VDI 版本再找日志。版本判断依据：日志路径（`C:\Windows\System32\LogonUI.log` = 旧版，`C:\sflogs\agent\SYSTEM\vdsso.log` = 新版）和日志格式（参考 1.2 节版本识别表）。
2. **域用户登录失败类问题必须收集 Windows System.evtx** 做 NETLOGON 5719（无法联系域控）/ Tcpip 4227（TCP 端口耗尽）的交叉验证。仅靠 VDSSO 日志只能确认"域控不可达"，无法定位"为什么不可达"。
3. **客户只给 vdsso.log 不给 rvlagent.log 时**：只能定位 SSO 组件层（凭据提供、登录验证），无法定位密码同步层（rvlagent.log 才记录 `同步失败` 错误码）。报告必须标注 `⚠️ 缺失 rvlagent.log，密码同步层根因无法确认`。

---

### 第零阶段：输入预处理 — 自动解压与 VDSSO 日志发现

#### 0.1 判断输入类型

| 输入类型 | 判断依据 | 处理方式 |
|---------|---------|---------|
| **单个日志文件** | 路径以 `vdsso.log`/`LogonUI.log` 结尾 | 直接进入第一阶段 |
| **压缩包** | 路径以 `.zip`/`.7z`/`.rar` 结尾 | 自动解压后扫描 VDSSO 日志 |

#### 0.2 压缩包自动解压

用户提供压缩包时，**自动调用 7-Zip 解压**，无需用户手动操作：

```powershell
$workDir = "VDI-Auto-Remediation/output/<case_id>/tmp_sso_work"
New-Item -ItemType Directory -Path $workDir -Force
& 7z x "<压缩包路径>" -o"$workDir" -y   # 7z 路径由 tools/env_check.py 探测，未安装时提示手动解压
```

#### 0.3 自动发现 VDSSO 日志文件

解压后递归扫描 VDSSO 日志文件：

```powershell
Get-ChildItem -Path $workDir -Recurse -Include "vdsso.log","LogonUI.log","rvlagent.log" |
  Select FullName, Length, LastWriteTime
```

#### 0.4 找不到 VDSSO 日志时的处理

如果解压后扫描不到目标日志文件，**必须明确告知用户**：

> ⚠️ **无法找到有效的 VDSSO 日志文件！**
> - 已扫描目录：`<临时目录路径>`
> - 已搜索文件类型：`vdsso.log`、`LogonUI.log`、`rvlagent.log`
> - **建议**：请确认压缩包内容是否正确，或手动指定日志文件路径。

---

### 第一阶段：前置准备

#### 1.1 确认输入文件
询问用户提供以下信息：
- 日志文件路径（`LogonUI.log` 或 `vdsso.log` 或 `rvlagent.log`）
- VDI 版本（如不确定，从日志推断）
- 故障现象描述（如：自动登录完全无效 / 偶尔失败 / 域用户失效 / 密码修改后失效）

使用 Glob 工具确认文件存在，获取文件大小。

#### 1.2 自动识别日志版本
根据日志内容自动判断：

| 特征 | 旧版 (LogonUI.log) | 新版 (vdsso.log) |
|------|-------------------|------------------|
| 文件路径 | `C:\Windows\System32\LogonUI.log` | `C:\sflogs\agent\SYSTEM\vdsso.log` |
| 时间戳格式 | `mm/dd/yy hh:mm:ss` | `mm-dd hh:mm:ss` 或类似 |
| 典型开头 | `[PID:xxxx TID:yyyy] [INFO] [VDSSO] ...` | `xxxxxx xxxx:xxxx [I]:vdsso {...}` |
| 函数名风格 | `CSSOProvider::SetUsageScenario` | `{CSSOProvider::SetUsageScenario:72}` |
| 自动登录特有标记 | 无 | `auto SSO login...`、`Provider auto login...`、`credential is changed.` |
| 锁屏标记 | 无 | `lock event is signal,ret=0` |
| 凭据变更标记 | 无 | `credential is changed.` |

#### 1.3 客户描述 → 日志关键字快速映射

> ⚠️ **重要**：一条客户原话可能对应多种根因。下表按**排查优先级**列出，工程师应根据日志实际情况（关键字是否出现、伴随日志、版本差异）逐项验证，避免单一归因。每条客户原话列出多种可能根因 + 区分判断。

**客户原话 1："每次都要手动输入密码" / "自动登录不生效"**

| 优先级 | 可能根因 | grep 关键字 | 区分判断 |
|--------|---------|------------|---------|
| 1 | 凭据未存储（开机首次正常） | `m_dwCredentialFlag:0` + `Usage Scenario:2` + 首次登录 | 开机场景首次无凭据属正常，手动输入一次后恢复 |
| 2 | 凭据未存储（锁屏异常） | `m_dwCredentialFlag:0` + `Usage Scenario:1` | 锁屏场景应有凭据，无凭据说明 agent 服务/DLL 加载异常 |
| 3 | 凭据失效（密码不匹配） | `m_dwCredentialFlag:非0` + `Status:0xc000006d` | 凭据存在但密码错，可能用户改过密码未同步 |
| 4 | 域名截断 | `User Name` 域名 ≠ `Input domain` 域名（如 c.gov vs hgpbc.gov） | 凭据存储时域名被截断 |
| 5 | 自动登录根本没触发 | 无 `CSSOLogin start auto login` / 无 `auto SSO login` | Credential Provider 被过滤/杀软拦截 |
| 6 | 域控不可达 | `Status:0xc000005e` / Win32 `1311` | VDSSO 组件正常，根因在 Windows 系统层 |
| 7 | 密码同步失败 | rvlagent.log `同步失败` + 错误码（0x80070005/0x800708C5） | "保持一致"场景，密码不符合策略或权限限制 |
| 8 | 用户名备份失败（非纯净首次） | `backup username failed : param is invalid!` + 首次登录 | 非纯净虚拟机首次开机正常现象 |
| 9 | 三方联动未传密码 | 无 SSO 尝试日志 + aTrust 场景 | aTrust 扫码登录但 VDI 密码未传给客户端 |
| 10 | 移动端不支持 | iOS 客户端 / Android 客户端版本 <5.9.6 | 已知限制，需联系研发 |

**客户原话 2："改了密码后 SSO 失效"**

| 优先级 | 可能根因 | grep 关键字 | 区分判断 |
|--------|---------|------------|---------|
| 1 | 密码不同步（未勾"保持一致"） | `Status:0xc000006d` + 未勾选保持一致 | 5.6.0+ 用户手动改密码后未重新手动登录一次 |
| 2 | 密码不同步（勾"保持一致"但失败） | rvlagent.log `同步失败` + `0x800708C5` | VDI 密码不符合 Windows 密码策略（长度/复杂度/历史） |
| 3 | 密码同步权限不足 | rvlagent.log `同步失败` + `0x80070005` | 虚拟机内勾选了"用户不能更改密码" |
| 4 | 密码过期 | `Status:0xc000006a` | 账户密码策略已过期，需更改密码 |
| 5 | 密码不符合复杂度 | `Status:0xc0000071` 或 `0x800708C5` | VDI 密码不符合复杂度要求 |
| 6 | 域用户域控密码策略不符 | `同步失败` + 域控密码策略错 | VDI 域用户 + 虚拟机内 Windows 本地账户，域控密码不符合本地策略 |
| 7 | 旧版无"保持一致"选项 | 5.5.6 前 + 用户改密码 | 旧版不支持自动改回 VDI 密码 |
| 8 | 同步成功但未重新登录 | `credential is changed` + 仍手动 | 需退出重新登录一次让 VDSSO 重新读取凭据 |

**客户原话 3："域用户登不进去但本地用户可以"**

| 优先级 | 可能根因 | grep 关键字 | 区分判断 |
|--------|---------|------------|---------|
| 1 | 域控不可达 | `Status:0xc000005e` / `1311` | VDSSO 正常，触发 Windows 深度排查 |
| 2 | 域名截断 | `User Name` 域名 ≠ `Input domain` 域名 | 域用户场景特有，凭据存储域名被截断 |
| 3 | 客户端未传递域密码 | 无 SSO 尝试日志 + `loginmode key:2` | aTrust/客户端未传域密码给 agent |
| 4 | 域账户被禁用/锁定 | `Status:0xc000006f` | 域策略限制 |
| 5 | 域账户已过期 | `Status:0xc0000070` | 账户有效期问题 |
| 6 | 域密码过期 | `Status:0xc000006a` | 需要在域控改密码 |
| 7 | 登录类型限制 | `Status:0xc0000232` | 域策略不允许此登录类型 |
| 8 | 域控 NetLogon 服务异常 | Windows NETLOGON 5719 | 服务未启动或 RPC 端口被拦截 |
| 9 | TCP/RPC 端口耗尽 | Windows Tcpip 4227 | ICMP 通但 TCP 不通 |

**客户原话 4："虚拟机重启后 SSO 异常" / "重启后恢复"**

| 优先级 | 可能根因 | grep 关键字 | 区分判断 |
|--------|---------|------------|---------|
| 1 | TCP 端口耗尽（重启前） | 重启前 `Status:0xc000005e` + Tcpip 4227 | 重启后 TCP 栈重置恢复，典型端口耗尽 |
| 2 | 域控临时不可达（重启前） | 重启前 `0xc000005e` + 重启后 `0x0` | 网络抖动/域控短暂离线 |
| 3 | GroupPolicy 处理失败 | Windows GroupPolicy 7017 + 错误码 58 | 策略应用失败导致域认证异常 |
| 4 | NetworkProfile 变更 | Windows NetworkProfile 10002 | 网络类别变更导致域控重新可达 |
| 5 | agent 服务未启动 | 重启后无 VDSSO 日志 | VDAgent 服务延迟启动或被禁用 |
| 6 | 凭据丢失（重启清空） | 重启后 `m_dwCredentialFlag:0` + Scenario:2 | 非纯净首次正常；非首次异常 |
| 7 | DNS 缓存问题 | 重启前失败 + 重启后成功 | DNS 缓存损坏，重启 flushdns |
| 8 | 域控重新可达 | Windows GroupPolicy 5308 | 重启后域控重新联系上 |

**客户原话 5："登录界面加载很慢"**

| 优先级 | 可能根因 | grep 关键字 | 区分判断 |
|--------|---------|------------|---------|
| 1 | 多个 Credential Provider 冲突 | 注册表 `Credential Providers` 多项 | 第三方指纹/人脸识别等冲突 |
| 2 | 安全软件延迟加载 | 杀软/EDR 日志 + 加载延迟 | 杀软在 LogonUI 加载时扫描 DLL |
| 3 | 域控查询超时 | `Status:0xc000005e` + 慢 | 域认证等待域控响应超时 |
| 4 | VDSso.dll 加载慢 | 日志时间戳间隔大 | DLL 加载阶段耗时 |
| 5 | 网络栈初始化慢 | Windows NetworkProfile 延迟 | 网络未就绪导致域查询超时 |
| 6 | DNS 解析慢 | `nslookup` 慢 | DNS 服务器响应慢或不可达 |

**客户原话 6："锁屏后无法自动解锁"**

| 优先级 | 可能根因 | grep 关键字 | 区分判断 |
|--------|---------|------------|---------|
| 1 | 锁屏场景凭据丢失 | `m_dwCredentialFlag:0` + `Usage Scenario:1` | 锁屏应有凭据，丢失为异常 |
| 2 | 锁屏事件未识别 | 无 `lock event is signal,ret=0`（新版） | 新版锁屏事件未触发 |
| 3 | agent 服务异常 | 无 VDSSO 日志 + 锁屏后 | VDAgent 服务挂掉 |
| 4 | VDSso.dll 卸载 | 锁屏后无加载日志 | DLL 被卸载或被拦截 |
| 5 | 安全软件拦截 | `backup username failed` + 锁屏 | 杀软拦截锁屏后重新加载 |
| 6 | 密码已变更未同步 | `Status:0xc000006d` + 锁屏 | 锁屏前用户改过密码 |
| 7 | 凭据被其他 Provider 清空 | 多个 Credential Provider | 其他 Provider 清空了凭据存储 |
| 8 | Scenario 识别错误 | `Usage Scenario:2` + 锁屏 | 场景识别错误导致走开机流程 |

**客户原话 7："SSO 偶尔成功偶尔失败"**

| 优先级 | 可能根因 | grep 关键字 | 区分判断 |
|--------|---------|------------|---------|
| 1 | 域控间歇不可达 | 间歇 `0xc000005e` | 域控负载高或网络抖动 |
| 2 | TCP 端口间歇耗尽 | 间歇 Tcpip 4227 | 高并发导致端口耗尽 |
| 3 | 多个 Credential Provider 争用 | 间歇失败 + 多 Provider | Provider 优先级争用 |
| 4 | 安全软件间歇拦截 | 间歇 `backup username failed` | 杀软规则间歇触发 |
| 5 | DNS 间歇解析失败 | 间歇 nslookup 失败 | DNS 服务器负载高 |
| 6 | 域控负载高 | 间歇超时 | 域控 CPU/IO 高 |
| 7 | 网络抖动 | 间歇网络丢包 | 交换机/网卡问题 |
| 8 | agent 服务间歇挂掉 | 间歇无日志 | 服务崩溃重启 |
| 9 | 时间不同步 | 间歇 Kerberos 失败 | Windows Time 服务异常 |

**客户原话 8："客户端提示密码错误" / "Status:0xc000006d"**

| 优先级 | 可能根因 | grep 关键字 | 区分判断 |
|--------|---------|------------|---------|
| 1 | 域名截断 | `User Name` 域名 ≠ `Input domain` 域名 | 凭据存储域名被截断 |
| 2 | 用户改密码未同步 | `0xc000006d` + 用户改过密码 | 未重新手动登录一次 |
| 3 | 密码同步失败 | rvlagent.log `同步失败` | "保持一致"场景失败 |
| 4 | 域控密码与本地不同步 | 域用户 + `0xc000006d` | 域控密码未同步到本地账户 |
| 5 | 凭据存储损坏 | `m_dwCredentialFlag:非0` + 持续失败 | 凭据文件损坏需重新登录 |
| 6 | 客户端传错密码 | aTrust 场景 + `0xc000006d` | 客户端传了错误密码 |
| 7 | 大小写敏感 | `0xc000006d` + 密码大小写 | 域账户密码大小写敏感 |
| 8 | 键盘布局问题 | `0xc000006d` + 间歇 | 输入法/键盘布局导致密码错 |
| 9 | 账户被锁 | 多次 `0xc000006d` + 后续 `0xc000006f` | 多次失败触发账户锁定 |

**客户原话 9："域控连不上" / "Status:0xc000005e"**

| 优先级 | 可能根因 | grep 关键字 | 区分判断 |
|--------|---------|------------|---------|
| 1 | TCP 端口耗尽 | Tcpip 4227 | 高并发 TIME_WAIT 耗尽端口 |
| 2 | DNS 解析失败 | nslookup 失败 | DNS 服务器不可达或配置错 |
| 3 | 防火墙拦截 RPC | telnet 域控 135/389 不通 | 防火墙规则拦截 RPC/LDAP |
| 4 | 域控 NetLogon 服务异常 | NETLOGON 5719 + 服务未启动 | 域控服务挂掉 |
| 5 | 域控离线 | ping 域控 IP 不通 | 域控关机或网络断 |
| 6 | GroupPolicy 处理失败 | GroupPolicy 7017 + 错误码 58 | 策略应用失败 |
| 7 | 网络栈异常 | 间歇网络丢包 | 网卡/驱动/交换机问题 |
| 8 | IPSec/VPN 隔离 | 域控在隔离区 | 安全策略隔离 |
| 9 | 时间不同步 | Kerberos 失败 | Windows Time 服务异常，时间偏差大 |
| 10 | 域控负载过高 | 域控 CPU 100% | 域控资源不足 |

**客户原话 10："用户名备份失败弹窗"**

| 优先级 | 可能根因 | grep 关键字 | 区分判断 |
|--------|---------|------------|---------|
| 1 | 非纯净虚拟机首次开机 | `backup username failed` + 首次 + Scenario:2 | 正常现象，手动输入一次即可 |
| 2 | 安全软件拦截 | `backup username failed` + 非首次 + 杀软日志 | 杀软拦截 VDSso.dll/LogonUI.exe |
| 3 | VDSso.dll 加载失败 | `backup username failed` + DLL 加载错 | DLL 缺失或损坏 |
| 4 | 注册表权限不足 | `backup username failed` + 注册表访问错 | Credential Provider 注册表权限 |
| 5 | agent 服务异常 | `backup username failed` + 无 agent 日志 | VDAgent 服务挂掉 |
| 6 | 凭据存储路径不可写 | `backup username failed` + 路径权限 | 存储路径被锁或只读 |
| 7 | 用户名格式异常 | `backup username failed` + 特殊字符 | 用户名包含特殊字符 |

**客户原话 11："iOS/Android 客户端 SSO 不工作"**

| 优先级 | 可能根因 | grep 关键字 | 区分判断 |
|--------|---------|------------|---------|
| 1 | iOS 不支持自动登录 | iOS 客户端 | 已知限制，iOS 客户端不支持 SSO |
| 2 | Android 版本过低 | Android 客户端 <5.9.6 | 需升级到 5.9.6+ |
| 3 | 客户端未传密码 | 无 SSO 尝试日志 | 客户端未将密码传给 agent |
| 4 | 移动端策略未下发 | rvlagent.log 无 [sso] | VDC 策略未配置移动端 SSO |
| 5 | 网络通道异常 | 无日志 + 移动端 | 移动端到虚拟机网络不通 |
| 6 | 客户端版本差异 | 实际版本 vs 期望 | 联系研发确认实际支持版本 |

**客户原话 12："aTrust 扫码登录后 SSO 失效"**

| 优先级 | 可能根因 | grep 关键字 | 区分判断 |
|--------|---------|------------|---------|
| 1 | VDI 密码未传给客户端 | 无 SSO 尝试日志 + aTrust 场景 | aTrust 扫码登录但 VDI 密码未传 |
| 2 | 密码传错 | `0xc000006d` + aTrust | 客户端传了错误密码 |
| 3 | 域名截断 | `User Name` 域名 ≠ `Input domain` | aTrust 传的域名被截断 |
| 4 | aTrust 配置未传递密码 | aTrust 配置项 | aTrust 未配置传递 VDI 密码 |
| 5 | loginmode key 错误 | `loginmode key` 非 3/4 | aTrust 场景应为 3（本地）/4（域） |
| 6 | aTrust 与 VDSSO 版本不匹配 | aTrust 版本 + VDSSO 版本 | 联调版本不兼容 |
| 7 | 域用户域控不可达 | `0xc000005e` + aTrust 域用户 | 与 aTrust 无关，域控问题 |
| 8 | 凭据未存储 | `m_dwCredentialFlag:0` + aTrust | 首次 aTrust 登录需手动一次 |

### 第二阶段：日志全面扫描与关键事件提取

#### 2.1 使用 Grep 批量搜索关键模式
对日志文件执行以下搜索：

```
搜索模式（根据版本选择）:
1. ERROR|错误|failed|FAILED|error           -- 所有错误信息
2. GetSSOLoginMode                          -- 功能开关状态
3. start auto login|AutoLogin               -- 自动登录触发
4. auto SSO login|Provider auto login       -- 新版自动登录执行链
5. credential is changed                    -- 新版凭据变更
6. lock event is signal                     -- 新版锁屏事件
7. ReportResult                             -- 登录结果上报
8. login success|login failed               -- 最终结果
9. Input domain|User Name                   -- 尝试登录的用户（重点关注域名）
10. backup username failed                  -- 用户名备份失败
11. m_dwCredentialFlag                      -- 凭据标志
12. Status:0x                               -- 状态码提取
13. Usage Scenario                          -- 场景标识（1=锁屏/2=开机）
14. 同步失败|err:                           -- 密码同步失败（rvlagent.log）
15. SSO thread is running|exiting           -- 线程生命周期
```

#### 2.2 提取登录会话时间线
从日志中识别每次登录尝试。**会话边界识别规则：**

| 会话开始标志 | 会话结束标志 |
|------------|------------|
| `SetUsageScenario` 或 `GetSSOLoginMode` 开始出现 | `ReportResult` 后出现 `login success/failed` |
| | `SSO thread is exiting` |
| | `CSSOProvider::UnAdvise` + `CSSOLogin::Start thread is not running` |

**为每个会话记录：**
- 开始/结束时间戳
- Usage Scenario 值（1=锁屏 / 2=开机）
- 用户（域名\用户名）
- m_dwCredentialFlag 值
- 自动登录是否触发（新版看 `auto SSO login` / 旧版看 `CSSOLogin start auto login`）
- 域名一致性（User Name 域名 vs Input domain 域名）
- 结果状态码
- 错误信息（如有）

#### 2.3 新老版本行为差异标记

在提取会话时，必须标记以下新版本特有行为：

| 标记 | 新版特征 | 旧版行为 |
|------|---------|---------|
| 自动登录尝试 | `auto SSO login...` + `Provider auto login...` | 仅 `CSSOLogin start auto login` |
| 凭据变更检测 | `credential is changed.` | 无此标记 |
| 锁屏事件 | `lock event is signal,ret=0` | 无此标记 |
| RefreshCredentials | 可能连续**两次**调用 | 通常单次调用 |

### 第三阶段：按工作流程逐步分析

#### 3.1 阶段一 — 组件加载与功能开关

检查：
- `VDSSO.dll` 是否被正常加载（日志中出现 `[VDSSO]` 前缀日志即表示已加载）。
- `GetSSOLoginMode` 返回值：
  - `query sso loginmode key : 2` → 通常表示域用户 SSO 功能已开启
  - `query sso loginmode key : 1` → 本地用户模式
  - 无该日志或查询失败 → 功能未启用或注册表项缺失。
- 查看 `rvlagent.log` 中过滤 `[sso]` 的行，确认 VDC 策略是否下发了 SSO 配置。

#### 3.2 阶段二 — 场景识别与自动登录线程启动

检查：
- `CSSOProvider::SetUsageScenario` 值：
  - **`Usage Scenario:1`** → **锁屏解锁场景**（用户已登录过，锁屏后重新解锁）
  - **`Usage Scenario:2`** → **开机/重启登录场景**（虚拟机首次启动或重启后的登录）
- **场景识别的诊断意义**：
  - Scenario:2（开机）首次无凭据属正常（`m_dwCredentialFlag:0`），Scenario:1（锁屏）通常凭据已存在
  - Scenario:2 失败概率 > Scenario:1
- 新版检查 `lock event is signal,ret=0` 是否出现（锁屏场景的辅助确认）
- `CSSOLogin start auto login` 是否出现
- `SSO thread is running` 是否正常
- 新版检查 `auto SSO login...` → `Provider auto login...` 链是否触发

**如果自动登录未尝试：**
- 策略未开启（`loginmode key` 不为启用值）
- 凭据提供程序被过滤（检查 `Credential Provider Filters` 注册表）
- VDAgent 未下发密码数据（域用户场景需依赖客户端传递密码）

#### 3.3 阶段三 — 凭据有效性判断与用户名/域名获取

**3.3.1 凭据标志分析（`m_dwCredentialFlag`）**

| 值 | 含义 | 后续行为 |
|----|------|---------|
| `m_dwCredentialFlag:0` | **无有效凭据** | 自动登录无法使用已存储密码，将回退到手动输入。通常伴随 `backup username failed : param is invalid!` |
| `m_dwCredentialFlag:1651533672`（或其它非0值） | **有有效凭据** | 密码已存储，继续尝试自动登录 |

**首次登录 vs 非首次的判断：**
- Scenario:2 + `m_dwCredentialFlag:0` → 非纯净虚拟机首次开机，属正常现象
- Scenario:1 + `m_dwCredentialFlag:0` → 异常，需排查agent服务、DLL加载
- 任意场景 + `m_dwCredentialFlag:非0` + `Status:0xc000006d` → 凭据存在但密码不匹配

**3.3.2 用户名与域名获取**

检查 `Input domain:xxx user:xxx` 显示的域名和用户名。

**高频故障 — 域名截断检测（必须执行）：**

| 检查项 | 方法 | 判断标准 |
|--------|------|---------|
| 凭据中的域名 | 查看 `User Name` 字段 | 如 `c.gov\shehui` |
| 实际登录的域名 | 查看 `Input domain` 字段 | 如 `hgpbc.gov` |
| 一致性比对 | 两字段的域名部分是否相同 | **不一致 = 域名截断，域认证将失败（0xc000006d）** |

**示例：**
```
[INFO] User Name:c.gov\shehui            ← 凭据中域名被截断
[INFO] Input domain:hgpbc.gov user:shehui ← 实际使用完整域名
```
- 如果 `User Name` 中为 `c.gov` 但 `Input domain` 中为 `hgpbc.gov`，说明凭据存储时域名被截断，后续自动登录使用截断域名会导致域认证失败。
- 但需注意：即使 User Name 显示截断域名，实际 LoginWinSystem 调用时可能使用 Input domain 中的完整域名，需以最终 ReportResult 为准。

**3.3.3 备份失败分析**

如果出现 `backup username failed : param is invalid!`：
- **非纯净虚拟机首次登录**：正常现象，用户手动输入一次即可
- **非首次登录仍出现**：检查 agent 服务状态、`VDsso.dll` 加载、注册表权限
- **安全软件拦截**：检查杀软/EDR 是否拦截了 VDSSO 组件

#### 3.4 阶段四 — 登录验证与结果上报

检查 `CSSOCredential::ReportResult` 行：

- **`Status:0x0, SubStatus:0x0`** + `login success` → 自动登录成功
- **`Status:0xc000006d`** + `login failed, code: 0xc000006d` → 用户名/密码错误
  - **常见原因（按排查优先级）：**
    1. 域名截断（`User Name` 域名与 `Input domain` 域名不一致）
    2. 用户在虚拟机内修改了密码，但未重新手动登录一次以更新存储的密码
    3. “保持和 VDI 密码一致”未勾选且用户修改了密码
    4. VDI 密码不符合 Windows 密码策略（勾选了“保持一致”）
- **`Status:0xc000006a`** → 密码过期，需要更改
- **`Status:0xc000006f`** → 账号被禁用/锁定
- **`Status:0xc0000070`** → 账号已过期
- **`Status:0xc0000071`** → 密码不符合复杂度要求
- **`Status:0xc0000232`** → 登录类型限制

**新版特有行为检查：**
- `credential is changed.` → 系统检测到凭据发生变化（通常是用户手动输入后更新了存储的密码），之后自动登录应能恢复
- 连续两次 `RefreshCredentials` 调用 → 正常行为，不影响功能

#### 3.5 阶段五 — 密码同步（勾选“保持和 VDI 密码一致”时）

查看 `rvlagent.log` 中 `同步失败` 相关日志：
- 错误码常见为 `0x80070005`（权限不足）或 `0x800708C5`（密码不符合策略）
- 同步失败后，用户需要手动输入密码，且不会自动改回 VDI 密码
- **以下情况密码同步必然失败：**
  - 虚拟机内勾选了“用户不能更改密码”
  - VDI 密码不符合 Windows 密码安全策略
  - VDI 域用户 + 虚拟机内 Windows 本地账户时，域控密码不符合 Windows 本地密码策略

### 第四阶段：综合诊断与报告输出

#### 4.1 故障根因决策树

```
登录失败 (Status ≠ 0x0)
│
├─ Status:0xc000006d (用户名/密码错误)
│  │
│  ├─ 检查域名一致性
│  │  ├─ User Name域名 ≠ Input domain域名 → 【域名截断故障】
│  │  └─ 一致 → 继续
│  │
│  ├─ 检查凭据标志
│  │  ├─ m_dwCredentialFlag:0
│  │  │  ├─ Usage Scenario:2 → 【首次开机无凭据，需手动输入一次】
│  │  │  └─ Usage Scenario:1 → 【凭据丢失，检查agent/DLL/安全软件】
│  │  └─ m_dwCredentialFlag:非0 → 凭据存在但密码不匹配
│  │
│  └─ 检查密码变更情况
│     ├─ 用户手动改过密码 + 未重新手动登录 → 【密码不同步】
│     ├─ 勾选“保持一致” + 同步失败 → 检查rvlagent.log错误码
│     │  ├─ 密码策略不符 → 【密码策略冲突】
│     │  └─ 用户不能更改密码 → 【权限限制】
│     └─ 三方联动/atrust场景 → 【密码未传递】
│
├─ Status:0xc000006a → 【密码过期】
├─ Status:0xc000006f → 【账号被禁用/锁定】
├─ Status:0xc0000070 → 【账号已过期】
├─ Status:0xc0000071 → 【密码不符合复杂度要求】
├─ Status:0xc0000232 → 【登录类型限制】
├─ Status:0xc000005e / Status:0xc00000dc / 1311 → 【域控制器不可达】
│  │
│  ├─ VDSSO 组件自身工作正常，问题在 Windows 系统层
│  ├─ 检查 ping 域控是否可达 → 可达则可能是 TCP/RPC 层问题
│  ├─ ⚠️ 触发 Windows 深度排查联动（见第五阶段）
│  └─ 常见底层原因：TCP 端口耗尽、DNS 解析失败、防火墙拦截 RPC、域控 NetLogon 服务异常
│
└─ 无 ReportResult 日志 → 【组件未加载/被拦截】
```

#### 4.1.1 日志正常但功能异常的兜底排查

> 适用场景：vdsso.log 显示 `login success` / `Status:0x0`，但客户反馈"还是没自动登录" / "登录界面还是出来了" / "桌面没进去"。此时 SSO 组件层已判定成功，问题在 Windows 后续会话链或桌面加载层。此节为兜底排查分支，避免在 VDSSO 日志已正常的情况下空转。

**排查分支表：**

| 排查方向 | 检查方法 | 关键证据 |
|---------|---------|---------|
| 1. Windows 后续会话启动失败（非 SSO 范围） | 查 Windows System.evtx 中 `Winlogon` 事件（Event ID 1/2/...）、用户配置文件加载事件 | SSO 已 `login success`，但 Winlogon 后续创建用户会话失败 |
| 2. 桌面加载失败 / User Profile Service 错误 | 查 System.evtx 中 `User Profile Service`（Event ID 1500/1502/1503/1511）、`Winlogon` 报错；建议联动 `win-logs-analyzer` | 漫游配置文件加载失败、临时配置文件加载、profile 损坏 |
| 3. LogonUI 加载了其他 Credential Provider 抢占 | 检查注册表 `HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Authentication\Credential Providers` 下所有项；检查 `Credential Provider Filters` 是否过滤了 VDSSO | 其他 Provider 抢占登录界面，导致 VDSSO 的 `login success` 后又被其他 Provider 接管 |
| 4. SSO 成功但桌面进程异常（explorer.exe 未起） | 查 System.evtx / Application.evtx 中 `explorer.exe` 启动失败、shell 加载错误；任务管理器查 explorer 进程 | 登录成功但无桌面，停留在黑屏/欢迎界面 |
| 5. 多个 Credential Provider 冲突 | 注册表 `Credential Providers` 下清点所有 Provider CLSID；`HKEY_CLASSES_ROOT\CLSID\XXXX` 找到对应 DLL；重命名冲突的 Provider DLL 后重启 | 登录界面加载多个 Provider，SSO 成功后被其他 Provider 覆盖 |
| 6. 安全软件延迟加载 / 延迟拦截 | 查杀软/EDR 日志，关注 SSO `login success` 时间点之后的拦截记录 | 杀软/EDR 在 SSO 成功后延迟拦截 explorer/shell 组件，导致桌面未起来 |
| 7. 用户配置文件加载超时 | 查 System.evtx 中 `User Profile Service` 超时事件；检查漫游/重定向配置 | 配置文件过大或网络路径慢导致超时 |
| 8. Group Policy 后处理失败 | 查 System.evtx 中 `GroupPolicy` 事件（7017/1500/1501/1502/1503） | 登录成功但 GPO 处理失败导致桌面/脚本未加载 |

**具体检查命令 / 操作：**

1. **查 Winlogon 事件**：在 Windows 事件查看器 → Windows 日志 → 系统，筛选源为 `Microsoft-Windows-Winlogon`，查看 SSO `login success` 时间点之后是否有错误事件。
2. **查 User Profile Service**：事件查看器 → 系统，筛选源为 `User Profile Service`，关注 Event ID 1500/1502/1511（配置文件加载失败）。
3. **检查 Credential Provider 注册表**：
   ```
   reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Authentication\Credential Providers" /s
   reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Authentication\Credential Provider Filters" /s
   ```
   确认 VDSSO 的 CLSID 存在且未被 Filters 过滤。
4. **检查 explorer.exe 进程**：在故障虚拟机上 `Ctrl+Shift+Esc` 打开任务管理器，查看是否有 `explorer.exe` 进程；若无则手动 `taskmgr → 运行新任务 → explorer.exe`。
5. **联动 win-logs-analyzer**：当上述检查指向 Windows 系统层（配置文件/GPO/Winlogon），建议调用 `win-logs-analyzer` skill 做深度交叉验证（参考第五阶段联动流程）。

> **关键判断**：当 VDSSO 日志显示 `login success` 但客户反馈功能异常时，**不要在 VDSSO 层继续深挖**，应立即转向 Windows 系统层排查，并主动询问用户是否需要调用 win-logs-analyzer。

#### 4.1.2 m_dwCredentialFlag 状态流转图

凭据标志 `m_dwCredentialFlag` 是 VDSSO 自动登录的核心状态变量，状态流转如下（基于知识库 3.3.1 节和 3.4 节内容）：

```
┌─────────────────────────────────────────────────────────────────────────┐
│                       m_dwCredentialFlag 状态流转图                       │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│   [初始] m_dwCredentialFlag:0（无凭据）                                  │
│        │                                                                 │
│        ├─ Scenario:2（开机）+ 首次登录 → 【正常】手动输入一次            │
│        │     │                                                          │
│        │     └─ 用户手动输入密码成功 → m_dwCredentialFlag:非0           │
│        │              (credential is changed 新版特有)                  │
│        │                                                                 │
│        ├─ Scenario:1（锁屏）+ m_dwCredentialFlag:0 → 【异常】           │
│        │     └─ 排查 agent 服务、VDSso.dll 加载、注册表权限、安全软件   │
│        │                                                                 │
│        ├─ 任意场景 + m_dwCredentialFlag:非0 → 【有凭据】尝试自动登录   │
│        │     │                                                          │
│        │     ├─ Status:0x0 → login success → 状态保持非0                │
│        │     │                                                          │
│        │     ├─ Status:0xc000006d → 密码不匹配                          │
│        │     │     ├─ 用户改过密码未同步 → 手动登录后更新               │
│        │     │     ├─ 域名截断 → 修域名后恢复                           │
│        │     │     └─ 持续失败 → 回退手动，状态可能仍为非0              │
│        │     │                                                          │
│        │     ├─ Status:0xc000006a → 密码过期 → 需更改密码               │
│        │     │                                                          │
│        │     ├─ Status:0xc000005e / 1311 → 域控不可达                   │
│        │     │     └─ VDSSO 组件正常，触发 Windows 深度排查              │
│        │     │                                                          │
│        │     └─ Status:其他错误码 → 按状态码表排查                       │
│        │                                                                 │
│        └─ 用户修改密码（勾选"保持一致"）                                 │
│              ├─ 同步成功 → m_dwCredentialFlag:非0（密码已更新）         │
│              └─ 同步失败 → rvlagent.log `同步失败` + 错误码             │
│                   └─ 用户需手动输入，不会自动改回 VDI 密码               │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

**关键判断：**
- 开机首次 `m_dwCredentialFlag:0` 是**正常**现象，无需排查
- 锁屏 `m_dwCredentialFlag:0` 是**异常**现象，需排查 agent/DLL/安全软件
- `m_dwCredentialFlag:非0` + `Status:0xc000006d` 是**凭据失效**，需排查密码同步/域名截断
- `m_dwCredentialFlag:非0` + `Status:0xc000005e` 是**域控不可达**，VDSSO 正常，需 Windows 层排查

#### 4.2 生成分析报告（Markdown + HTML）

**必须同时生成两种格式的报告**，保存到 `VDI-Auto-Remediation/output/<case_id>/`（若不可访问则 fallback 到日志源文件所在目录）下。

**文件命名规则：**
- VDSSO 独立报告（未联动 Windows 日志）：
  - Markdown：`VDSSO分析_<日志文件名>_<YYYYMMDD_HHMMSS>.md`
  - HTML：`VDSSO分析_<日志文件名>_<YYYYMMDD_HHMMSS>.html`
- 合并报告（已联动 Windows 日志）：
  - Markdown：`VDSSO分析_完整合并报告_<YYYYMMDD>.md`
  - HTML：`VDSSO分析_完整合并报告_<YYYYMMDD>.html`
- Windows 日志补充报告（独立保留）：
  - Markdown：`VDSSO分析_补充_WinEventLog_<YYYYMMDD_HHMMSS>.md`
  - HTML：`VDSSO分析_补充_WinEventLog_<YYYYMMDD_HHMMSS>.html`

**示例：** 
- 独立：`VDSSO分析_vdsso_20260520_143022.md`
- 合并：`VDSSO分析_完整合并报告_20260714.md`
- 补充：`VDSSO分析_补充_WinEventLog_20260714_160000.md`

---

##### 4.2.1 Markdown 报告内容结构

```markdown
## VDSSO 自动登录诊断报告

### 1. 分析概况
- **分析时间：** `[yyyy-MM-dd HH:mm:ss]`
- **日志文件：** `[文件名及路径]`
- **日志版本：** `[旧版(LogonUI.log) / 新版(vdsso.log)]`
- **辅助日志：** `[是否包含rvlagent.log]`
- **分析会话数：** `[检测到的登录尝试总数]`
- **内置知识库版本：** `完整内嵌 VDSSO 知识库 v2.0（基于 2026-05-19 文档）`

### 2. 环境信息
- **VDI 版本推断：** `[从日志路径和格式推断]`
- **Windows 系统：** `[如有则提取]`
- **登录用户类型：** `[本地账户 / 域账户]`
- **用户名：** `[从日志提取]`
- **域名（凭据中）：** `[从 User Name 字段提取]`
- **域名（实际登录）：** `[从 Input domain 字段提取]`
- **域名一致性：** `[一致/不一致（截断：XX→YY）]`
- **SSO 功能开启状态：** `[是/否，依据 GetSSOLoginMode]`
- **loginmode key 值：** `[具体值]`

### 3. 关键配置检查
- **VDSso.dll 存在：** `[是/否/未检查]`
- **Credential Provider 注册表：** `[是否包含 VDSSO CLSID]`
- **安全软件白名单：** `[用户反馈]`
- **“保持和 VDI 密码一致”勾选：** `[根据日志行为推断]`
- **用户“不能更改密码”属性：** `[如有信息]`

### 4. 故障分析（按登录会话）
#### 会话 [N] - `[开始时间戳]` ~ `[结束时间戳]`
**场景类型：** `[Usage Scenario:1(锁屏) / Usage Scenario:2(开机)]`
**新版本特有标记：** `[auto SSO login / Provider auto login / credential is changed / lock event is signal — 如适用]`

| 阶段 | 状态 | 关键发现 | 日志证据 |
|------|------|---------|---------|
| 功能开关查询 | `[成功/失败]` | `[mode key 值]` | `[时间戳+日志行]` |
| 自动登录线程 | `[启动/未启动/快速退出]` | - | `[时间戳+日志行]` |
| 凭据标志 | `[有效/无效]` | `[m_dwCredentialFlag 值]` | `[时间戳+日志行]` |
| 用户名获取 | `[成功/备份失败]` | `[显示的用户名]` | `[时间戳+日志行]` |
| 域名一致性 | `[一致/不一致]` | `[User Name域名 vs Input domain域名]` | `[时间戳+日志行]` |
| 自动登录执行 | `[已执行/未执行]` | `[新版本：auto SSO login链]` | `[时间戳+日志行]` |
| 密码验证 | `[成功/失败]` | `[Status 状态码]` | `[时间戳+日志行]` |
| 登录结果 | `[成功/失败]` | `[login success/failed+错误码]` | `[时间戳+日志行]` |
| 密码同步（如有） | `[成功/失败/未触发]` | `[错误码]` | `[时间戳+日志行]` |

**异常详情：**
`[列出所有错误日志及其解读，参考内置知识库中的状态码和故障映射]`

**域名截断详情（如有）：**
- 凭据中域名：`[xxx]`
- 实际登录域名：`[yyy]`
- 影响：`[域认证可能使用截断/完整域名，需以最终结果判断]`

### 5. 多会话时间线总览
| 会话# | 时间 | 场景 | 用户 | 凭据标志 | 域名一致 | 结果 | 错误码 |
|-------|------|------|------|---------|---------|------|--------|
| 1 | `[时间]` | `[1/2]` | `[用户名]` | `[0/非0]` | `[Y/N]` | `[成功/失败]` | `[如有]` |
| 2 | ... | ... | ... | ... | ... | ... | ... |

### 6. 根因结论
**故障类别：** `[从故障分类表中选择]`
**严重程度：** `[致命/严重/中等/轻微]`
**结论：** `[一句话描述根因]`
**证据链：**
1. `[证据1：时间戳 + 日志内容 + 函数名]`
2. `[证据2]`
3. `[证据3]`

### 7. 修复建议
- **立即操作：** `[针对根因的具体步骤]`
  - 如密码不同步：在虚拟机内手动登录一次以同步密码
  - 如域名截断：检查 VDC 用户名配置是否包含完整域名
  - 如安全软件拦截：添加 `VDSso.dll`、`LogonUI.exe` 到白名单
  - 如密码策略冲突：检查 `secpol.msc` 密码策略，确保 VDI 密码符合要求
  - 如权限限制：取消虚拟机内”用户不能更改密码”选项
  - 如凭据冲突：重命名冲突的 Credential Provider DLL 并重启
  - **如域控制器不可达**：优先排查 TCP/IP 端口耗尽（`netstat -ano` 查看 TIME_WAIT）、DNS 解析（`nslookup`）、防火墙 RPC 端口拦截
  - **如 TCP 端口耗尽**：参考 [微软端口耗尽解决方案](https://learn.microsoft.com/en-us/troubleshoot/windows-client/networking/tcp-ip-port-exhaustion-troubleshooting)
- **验证方法：** `[重启虚拟机或锁屏重登录，观察是否自动进入]`
- **补充说明：** `[已知缺陷：iOS 不支持、三方联动需单独适配、移动端版本要求 5.9.6+等]`

### 8. Windows 事件日志交叉验证（如已联动）
> 📋 本章节仅在已调用 win-logs-smart-analyzer 进行联动分析时填充。

**数据来源：** `[Windows Event Log 目录路径]`
**分析窗口：** `[时间范围]`

#### 8.1 关键 Windows Event Log 发现
| 时间 | 日志通道 | Event ID | 级别 | 摘要 | 对应 VDSSO 会话 |
|------|---------|----------|------|------|----------------|
| `[时间]` | `[通道]` | `[ID]` | `[级别]` | `[摘要]` | `[会话#]` |

#### 8.2 系统层根因补充
**VDSSO 结论：** `[VDSSO 层面的根因，如”域控制器不可达:0xc000005e”]`
**Windows 日志补充：** `[Windows 日志揭示的底层原因，如”TCP/IP 端口耗尽:EventID 4227”]`
**合并置信度：** `[提升后的置信度，如 从 70% → 85%]`

#### 8.3 VDSSO ↔ WinEventLog 证据链对照
| # | VDSSO 证据 | WinEventLog 证据 | 交叉验证结果 |
|---|-----------|-----------------|-------------|
| 1 | `[VDSSO 日志条目]` | `[WinEvent 条目]` | `[一致/补充/矛盾]` |

#### 8.4 合并时间线
```
<时刻1> [VDSSO] <事件A>
<时刻2> [WinEvent] <事件B>  ← 与 VDSSO 事件A 交叉验证
<时刻3> [VDSSO] <事件C>
...
```

---
*本报告由 vdi-vdesk-sso-analyzer v3.0 技能自动生成*

### 🧩 跨 Skill 关联推荐（如适用）

> VDSSO 分析完成后，若根因指向以下领域，建议调用对应 Skill：

| 根因指向 | 推荐调用 Skill | 触发条件 |
|---------|--------------|---------|
| 系统蓝屏/崩溃 (BugCheck 或 Kernel-Power 41 BugcheckCode≠0) | `vdi-windump-analyzer` | 发现 .dmp 文件或蓝屏事件 |
| 网络栈异常 (Tcpip/DNS/Dhcp/WinHTTP) | `network-packet-analyzer` | 需抓包分析网络流量 |
```

##### 4.2.2 HTML 报告生成规范

HTML 报告优先使用共享转换器生成：`PYTHONIOENCODING=utf-8 python "VDI-Auto-Remediation/skills/shared/md_to_html.py" <md文件> --title "VDSSO 诊断报告"`（Windows 无 `python` 时用 `py -3`）。若转换器不可用，则使用下方模板手动生成自包含 HTML。

HTML 报告必须包含与 Markdown 报告**完全相同的内容**，并额外提供以下增强：

- **样式要求**：
  - 使用 `viewport` 适配移动端和桌面端。
  - 深色/浅色自适应或固定浅色科技风格（推荐浅灰背景、清晰卡片式布局、等宽字体用于日志）。
  - 表格具有条纹背景、边框、悬停高亮。
  - 状态码和错误级别用不同颜色标注（如 `0x0` 绿色，`0xc000006d` 红色，警告橙色）。
  - 代码块使用等宽字体和深色背景。
  - 页面标题、章节标题层级分明，支持锚点跳转（可选）。

- **额外交互/排版优势**：
  - 为每个会话的表格添加折叠/展开功能（可选），或者至少保持清晰分段。
  - 在关键结论部分使用高亮框（背景色或左边框）强调。
  - 若有多会话，提供目录（Table of Contents）快速跳转。

- **生成方式**：
  - 基于已生成的 Markdown 内容，通过规则转换构建 HTML，或直接生成 HTML 字符串。
  - 严禁在 HTML 中引用外部网络资源（如字体、CSS CDN），必须内联所有样式。
  - 输出文件必须使用 `Write` 工具写入到报告目录。

##### 4.2.3 HTML 基础模板（示例）

以下为推荐的 HTML 结构，可直接填充动态内容：

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <title>VDSSO 诊断报告 - {{日志文件名}}</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        body {
            font-family: 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif;
            background: #f5f7fc;
            color: #1e2a3a;
            line-height: 1.5;
            padding: 2rem;
        }
        .container {
            max-width: 1300px;
            margin: 0 auto;
            background: white;
            border-radius: 24px;
            box-shadow: 0 10px 30px rgba(0,0,0,0.05);
            overflow: hidden;
            padding: 2rem 2rem 3rem 2rem;
        }
        h1 {
            font-size: 1.8rem;
            font-weight: 600;
            border-left: 5px solid #0066cc;
            padding-left: 1rem;
            margin-bottom: 1.5rem;
            color: #0b2b3b;
        }
        h2 {
            font-size: 1.4rem;
            margin: 1.5rem 0 1rem 0;
            padding-bottom: 0.4rem;
            border-bottom: 2px solid #e2e8f0;
            color: #0f3b5c;
        }
        h3 {
            font-size: 1.2rem;
            margin: 1.2rem 0 0.8rem 0;
            color: #1e4a76;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            margin: 1rem 0;
            font-size: 0.9rem;
            box-shadow: 0 1px 2px rgba(0,0,0,0.03);
        }
        th, td {
            border: 1px solid #e2e8f0;
            padding: 0.75rem 1rem;
            text-align: left;
            vertical-align: top;
        }
        th {
            background-color: #f1f5f9;
            font-weight: 600;
            color: #0c4a6e;
        }
        tr:nth-child(even) {
            background-color: #fafcff;
        }
        tr:hover {
            background-color: #f0f7ff;
        }
        code {
            font-family: 'JetBrains Mono', 'SF Mono', 'Fira Code', monospace;
            background: #1e2a3a;
            color: #e2e8f0;
            padding: 0.2rem 0.4rem;
            border-radius: 6px;
            font-size: 0.85rem;
            white-space: pre-wrap;
            word-break: break-all;
        }
        pre {
            background: #1e2a3a;
            color: #e2e8f0;
            padding: 1rem;
            border-radius: 12px;
            overflow-x: auto;
            margin: 1rem 0;
        }
        pre code {
            background: none;
            padding: 0;
            color: inherit;
        }
        .status-success {
            color: #0e7b32;
            font-weight: 600;
        }
        .status-failure {
            color: #c62828;
            font-weight: 600;
        }
        .status-warning {
            color: #ed6c02;
            font-weight: 600;
        }
        .highlight-box {
            background: #eef2ff;
            border-left: 4px solid #2563eb;
            padding: 1rem 1.5rem;
            border-radius: 12px;
            margin: 1rem 0;
        }
        .badge {
            display: inline-block;
            background: #e2e8f0;
            border-radius: 30px;
            padding: 0.2rem 0.7rem;
            font-size: 0.75rem;
            font-weight: 600;
            margin-right: 0.5rem;
        }
        .toc {
            background: #f8fafc;
            border-radius: 16px;
            padding: 1rem 1.5rem;
            margin-bottom: 2rem;
        }
        .toc ul {
            margin-left: 1.2rem;
        }
        hr {
            margin: 1.5rem 0;
            border: 0;
            height: 1px;
            background: #e2e8f0;
        }
        footer {
            font-size: 0.8rem;
            text-align: center;
            margin-top: 2rem;
            color: #5b6e8c;
            border-top: 1px solid #e2e8f0;
            padding-top: 1.5rem;
        }
        @media (max-width: 700px) {
            body { padding: 0.8rem; }
            .container { padding: 1rem; }
            th, td { padding: 0.5rem; }
        }
    </style>
</head>
<body>
<div class="container">
    <!-- 动态插入报告内容（按照 Markdown 章节转换） -->
    <!-- 所有表格、段落、代码块都使用对应 HTML 标签 -->
</div>
</body>
</html>
```

##### 4.2.4 生成步骤

1. **先生成 Markdown 内容**（按照 4.2.1 结构）并写入 `.md` 文件。
2. **将 Markdown 内容转换为 HTML**：
   - 解析 Markdown 标题、段落、表格、列表、代码块。
   - 应用上述 HTML 模板，将转换后的内容放入 `.container` 内。
   - 根据报告内容动态添加状态类（如登录成功时 `<span class="status-success">成功</span>`）。
   - 如存在域名截断等明显错误，在 “根因结论” 区域额外增加醒目提醒框。
3. **同时写入 `.html` 文件**。
4. **向用户返回两个文件的路径**，并提示：“已生成 Markdown 和 HTML 格式报告，请查阅。”

#### 4.4 快速验证修复步骤

> 适用场景：根据根因结论完成修复后，工程师需要在客户环境快速验证修复是否生效。下表针对每个典型修复动作，列出验证方法与预期结果。所有验证都需要在**虚拟机重新登录**或**锁屏后重新解锁**后进行（SSO 在登录时触发）。

| 修复动作 | 验证方法 | 预期结果 |
|---------|---------|---------|
| 修了域名截断 | 重新登录后查 vdsso.log | `User Name` 域名完整 + 无 `Status:0xc000006d` |
| 手动登录一次同步密码 | 重新登录后查 vdsso.log | `m_dwCredentialFlag` 从 0 变非 0 + `credential is changed`（新版） |
| 加白名单（VDSso.dll/LogonUI.exe） | 重新登录后查 vdsso.log | 无 `backup username failed` + 自动登录成功 |
| 修了密码同步失败 | 重新登录后查 rvlagent.log | 无 `同步失败` + 密码已同步 |
| 检查密码策略 | `secpol.msc` → 密码策略 | VDI 密码符合策略 |
| 取消"用户不能更改密码" | 用户属性→取消勾选 | rvlagent.log 同步成功 |
| 修了 Credential Provider 冲突 | 注册表重命名冲突 DLL 后重启 | 登录界面加载正常 + 自动登录恢复 |
| 修了域控不可达 | `ping 域控IP` + `nltest /dsgetdc:域名` | 域控可达 + `Status:0x0` |
| 修了 TCP 端口耗尽 | `netstat -ano` TIME_WAIT 减少 | 无 Tcpip 4227 事件 |
| 检查 DNS 解析 | `nslookup 域控域名` | 解析正确 |
| 检查防火墙 RPC 端口 | `telnet 域控IP 135` + `telnet 域控IP 389` | RPC 端口可达 |
| 客户端升级到 5.9.6+（移动端） | 客户端版本号 | Android 自动登录可用，iOS 仍不支持 |
| 修了三方联动未传密码 | aTrust 配置传递 VDI 密码 | SSO 尝试日志出现 |

**验证说明：**

1. **触发时机**：所有验证都需要在**虚拟机重新登录**或**锁屏后重新解锁**后进行（SSO 在登录时触发，不重新登录无法观察修复效果）。
2. **域控不可达类问题的特殊验证**：可能需要**重启虚拟机**而非仅重新登录，以重置 TCP 栈/服务（端口耗尽、DNS 缓存、NetLogon 服务等）。
3. **日志时间戳对齐**：验证时务必确认日志时间戳对应的是修复后的登录会话，而非修复前的历史记录（vdsso.log 为追加写入，新旧会话共存）。
4. **多会话验证**：对于"偶尔成功偶尔失败"类问题，需连续验证 3-5 次登录会话才能确认修复。
5. **rvlagent.log 单独验证**：密码同步类修复需单独看 rvlagent.log 中的 `同步失败` 是否消失，vdsso.log 只能看登录结果，看不到同步过程。

### 第五阶段：Windows 系统层深度排查联动（条件触发）

> **设计原则**：VDSSO 日志只能告诉你"域认证失败了，错误码是 X"，但无法告诉你 **为什么** 域控不可达。当根因指向 Windows 系统层（网络栈、域控通信、TCP/IP 等）时，应**主动询问用户**是否需要调用 Windows 日志分析技能进行深度排查。**绝不强制调用**，由用户决定。

#### 5.1 触发条件

当 VDSSO 分析中出现以下**任一**条件时，标记为"需要 Windows 层深度排查"：

| 触发条件 | 判断依据 | 说明 |
|----------|---------|------|
| **域控制器不可达** | `Status:0xc000005e` / Win32 `1311` | NetLogon 无法联系任何 DC |
| **网络路径错误** | `Status:0xc00000dc` / Win32 `58` (ERROR_BAD_NET_RESP) | 网络响应异常 |
| **TCP/RPC 连接失败** | TC_QUERY 成功但 TC_VERIFY 失败 | ICMP 可达但 TCP 不通，典型端口耗尽症状 |
| **多会话持续域控失败** | 连续 2+ 个会话均报域控相关错误 | 排除瞬时网络抖动 |
| **涉及域用户登录** | `loginmode key : 2` + 任意失败 | 域环境下的所有异常都应关注底层网络 |
| **用户报告"重启后恢复"** | 日志显示重启前失败、重启后成功 | 重启后 TCP 栈/服务重置恢复，说明问题不在配置层面 |

#### 5.2 使用 AskUserQuestion 询问用户

**满足触发条件后，必须使用 `AskUserQuestion` 工具询问用户**，格式如下：

```
问题: "VDSSO 分析发现根因指向 Windows 系统层（域控制器不可达/网络栈异常），是否需要调用 Windows 日志分析技能进行深度排查？"
选项:
  - "是，调用 win-logs-analyzer 深度排查" (推荐)
    说明: 将从 Windows Event Log 层面交叉验证根因，可能发现 TCP 端口耗尽、DNS 故障、
          防火墙拦截、域控服务异常等 VDSSO 日志无法揭示的底层原因。
  - "否，仅使用 VDSSO 分析结论"
    说明: 报告将标注"Windows 系统层未交叉验证"，置信度可能降低。
  - "稍后再说，先看 VDSSO 报告"
    说明: 先生成 VDSSO 独立报告，报告中会保留"建议补充 Windows 日志分析"的提示。
```

#### 5.3 用户选择"是"时的联动流程

1. **不关闭当前 VDSSO 分析上下文** — 保留已提取的所有会话数据和时间线
2. **向用户确认 Windows 日志路径**：
   - 典型路径：与 VDSSO 日志同目录下的 `Windows-Logs\` 子目录，或用户另行提供
   - 问题时间点：使用 VDSSO 分析中确认的**首个域控失败会话的时间戳**
3. **调用 win-logs-smart-analyzer skill**：
   - 传递参数：日志目录 + 问题时间点 + 问题现象（如"域用户 SSO 登录失败，Status:0xc000005e，域控制器不可达"）
   - 等待 Windows 日志分析完成
4. **交叉验证与合并**：
   - 将 Windows 日志发现与 VDSSO 会话时间线交叉比对
   - 重点关注：Tcpip 4227（端口耗尽）、NETLOGON 5719、GroupPolicy 7017、Winlogon 2、NetworkProfile 状态变更
   - 将 Windows 层的发现作为**系统级验证**（📋 Callout）嵌入 VDSSO 报告的对应章节
5. **生成合并报告**：
   - 文件命名：`VDSSO分析_完整合并报告_<YYYYMMDD>.md` + `.html`
   - 以 VDSSO 为主体框架（约 70% 篇幅），Windows 日志发现作为辅助验证（约 30% 篇幅）

#### 5.4 用户选择"否"或"稍后"时的处理

- **"否"**：按标准流程生成 VDSSO 独立报告，在根因结论中标注 `⚠️ 未进行 Windows 系统层交叉验证，置信度受限`
- **"稍后"**：先生成 VDSSO 独立报告，在根因结论末尾添加独立调用框：
  ```
  > 💡 **建议补充 Windows 日志分析**：当前证据链止于域控制器不可达（Status:0xc000005e），
  > 但无法确定底层根因（网络栈异常/端口耗尽/DNS 故障/防火墙拦截）。
  > 如需深度排查，请提供 Windows Event Log 目录，可调用 win-logs-analyzer 进一步分析。
  ```

#### 5.5 Windows Event Log 交叉验证速查

当联动 Windows 日志分析后，重点关注以下 Event ID 与 VDSSO 发现的对应关系：

| VDSSO 发现 | 对应 WinEventLog 验证点 | Event ID | 关键字段 |
|-----------|------------------------|----------|---------|
| `Status:0xc000005e` | NETLOGON 无法联系 DC | **5719** | ErrorCode |
| `Status:0xc000005e` + TC_VERIFY 失败 | **TCP/IP 端口耗尽** | **Tcpip 4227** | 端口数、时间 |
| `TC_QUERY` 成功但 `TC_VERIFY` 失败 | GroupPolicy 处理失败 | **7017** | 错误码 58 |
| `Status:1311` (Win32) | Winlogon 登录失败 | **2** | Win32Status |
| 重启后恢复 | 网络配置文件变更 | **NetworkProfile 10002** | 网络类别 |
| 重启后恢复 | 域控重新可达 | **GroupPolicy 5308** | DC 名称 |
| 用户强制重启 | 意外关机 | **Kernel-Power 41** | BugcheckCode:0 |
| 用户强制重启 | 非正常关机 | **Kernel-Boot 多个** | LastShutdownGood:False |

### 第六阶段：多日志关联分析（可选）

如果同时提供了 `vdsso.log` 和 `rvlagent.log`，执行以下关联分析：

1. 将 `rvlagent.log` 中的 `[sso]` 开启记录与 `vdsso.log` 中的 `GetSSOLoginMode` 对比，确认策略一致性。
2. 将密码同步失败的错误码与 Windows 安全日志（如有）关联。
3. 比较多次登录尝试中 `m_dwCredentialFlag` 值的变化，判断密码更新是否成功：
   - 首次 `m_dwCredentialFlag:0` → 后续变为非0 → 手动登录成功，凭据已存储
   - 持续为0 → 凭据始终无法存储，需排查agent/安全软件
4. 对比新老版本日志中域名字段的一致性变化：
   - 新版本 `auto SSO login` 触发后的 `credential is changed` 是否改善了域名截断问题

---

## 日志关键函数速查表

### 旧版 (LogonUI.log) 核心函数

| 函数名 | 典型日志行 | 阶段 | 关注点 |
|--------|-----------|------|--------|
| `GetSSOLoginMode` | `query sso loginmode key : X` | 策略 | **key值说明：0=未登录/未知，1=本地用户，2=域用户，3=aTrust登录后的本地用户，4=aTrust登录后的域用户，5=UOS本地用户，6=UOS域用户** |
| `CSSOLogin start auto login` | - | 启动 | 自动登录是否触发 |
| `SSO thread is running` | - | 线程 | 线程创建成功 |
| `SSO thread is exiting` | - | 线程 | 线程退出，会话结束 |
| `CSSOLogin::Start thread is not running` | - | 线程 | 线程未启动或已结束 |
| `CSSOProvider::SetUsageScenario` | `Usage Scenario:X` | 场景 | **1=锁屏解锁, 2=开机登录** |
| `CSSOProvider::GetCredentialCount` | `Count:X` | 凭据 | 枚举到的凭据数量 |
| `CSSOProvider::RefreshCredentials` | `Usage Scenario:X` | 凭据 | 刷新凭据 |
| `CSSOCredential::SetSelected` | `MustChangePwd:X, autoLogon:X` | 凭据 | 是否需要改密码、是否自动登录 |
| `CSSOCredential::GetSerialization` | `LoginWinSystem ret:0` | 验证 | 0=调用成功（非密码正确） |
| `CSSOCredential::ReportResult` | `Status:0x..., SubStatus:0x...` | 结果 | 最终状态 |
| `login success` | - | 结果 | 登录成功 |
| `login failed, code: XXX` | - | 结果 | 登录失败+错误码 |
| `backup username failed` | `param is invalid!` | 备份 | 凭据无效/安全软件拦截 |
| `m_dwCredentialFlag` | 值在日志中 | 凭据 | 0=无效, 非0=有效 |
| `Input domain:xxx user:xxx` | - | 用户 | 实际登录域名和用户名 |
| `User Name:xxx\yyy` | 日志行内 | 凭据 | 凭据中存储的域名和用户名 |
| `CSSOCredential::Advise` / `UnAdvise` | - | 生命周期 | 凭据提供程序的订阅/取消 |

### 新版 (vdsso.log) 核心函数

| 函数名 | 典型日志行 | 阶段 | 关注点 |
|--------|-----------|------|--------|
| `GetSSOLoginMode:88` | `query sso loginmode key : X` | 策略 | 同旧版 |
| `CSSOProvider::SetUsageScenario:72` | `Usage Scenario:X dwFlag:0` | 场景 | **1=锁屏, 2=开机** |
| `CSSOLogin::StartLogin:698` | `CSSOLogin start auto login` | 启动 | - |
| `lock event is signal,ret=0` | - | 场景 | **锁屏事件确认（新版特有）** |
| `CSSOLogin::ThreadProc:108` | `auto SSO login...` | 线程 | **自动登录入口（新版特有）** |
| `CSSOLogin::AutoLogin:462` | `Provider auto login...` | 执行 | **Provider层执行（新版特有）** |
| `CSSOLogin::AutoLogin:471` | `credential is changed.` | 变化 | **凭据更新（新版特有）** |
| `IsUserAuthed:459` | `Input domain:xxx user:xxx` | 用户 | - |
| `CSSOCredential::GetSerialization:755` | `LoginWinSystem ret:0` | 验证 | - |
| `CSSOCredential::ReportResult:770` | `Status:0x..., SubStatus:0x...` | 结果 | - |
| `CSSOCredential::ReportResult:908` | `login success` | 结果 | - |
| `CSSOCredential::ReportResult` | `login failed, code: <错误码>` | 结果 | 失败+错误码 |
| `SSO thread is running` / `exiting` | - | 线程 | 同旧版 |
| `backup username failed` | `param is invalid!` | 备份 | 同旧版 |

### 辅助日志 (rvlagent.log)

| 关键字 | 含义 | 排查用途 |
|--------|------|---------|
| `[sso]` | SSO 功能相关配置 | 确认 VDC 策略是否下发 SSO |
| `同步失败` | 密码同步失败 | 定位密码同步根因 |
| `err:` + 错误码 | 具体错误 | 结合 Windows 错误码表分析 |

### 新老版本核心差异对照

| 维度 | 旧版（5.5.6之前） | 新版（5.5.6及之后） |
|------|-------------------|---------------------|
| **自动登录触发标识** | 仅 `CSSOLogin start auto login` | + `auto SSO login...` + `Provider auto login...` |
| **凭据变更提示** | 无 | `credential is changed` |
| **凭据无效时行为** | 进入登录流程后回退手动输入 | 同样回退，但有更清晰的 `backup username failed` |
| **锁屏事件标识** | 无 | `lock event is signal,ret=0` |
| **RefreshCredentials** | 通常单次调用 | 可能连续两次调用 |
| **首次凭据无效表现** | 直接等待用户输入 | SSO线程有更完整的生命周期记录 |
| **“保持和VDI密码一致”** | 不支持 | 支持（勾选/不勾选两种行为） |

---

## 典型故障场景实证（基于日志分析）

> 以下场景均基于内置知识库中的日志关键字、错误码、状态码表整理，每个场景按"客户描述 + 日志证据 + 根因 + 修复建议 + 验证方法"五段式结构。分析时可作为根因结论的实证参考。

### 场景A：域名截断导致域认证失败

- **客户描述**：域用户登录失败，每次都要手动输入密码。
- **日志证据**：
  - `User Name:c.gov\shehui`（凭据中域名被截断）
  - `Input domain:hgpbc.gov user:shehui`（实际使用完整域名）
  - `CSSOCredential::ReportResult, Status:0xc000006d, SubStatus:0x0`
  - `login failed, code: 0xc000006d`
- **根因**：凭据存储时域名被截断（`c.gov` 而非 `hgpbc.gov`），导致域认证时使用的域名与实际域控域名不一致，返回 `0xc000006d`（用户名/密码错误）。
- **修复建议**：检查 VDC 用户名配置是否包含完整域名（应为 `hgpbc.gov\shehui` 而非 `c.gov\shehui`）；确认客户端传给 agent 的域名未被截断。
- **验证方法**：重新登录后查 vdsso.log，确认 `User Name` 中域名完整（`hgpbc.gov`），且无 `Status:0xc000006d`，最终 `login success`。

### 场景B：密码不同步导致自动登录失败

- **客户描述**：用户改了密码后 SSO 失效，每次都要手动输入。
- **日志证据**：
  - `m_dwCredentialFlag:非0`（凭据存在但密码不匹配）
  - `CSSOCredential::ReportResult, Status:0xc000006d`
  - 用户近期改过密码 + 未勾选"保持和 VDI 密码一致"
  - rvlagent.log 无 `同步失败`（未触发同步）
- **根因**：用户手动改密码后，系统未自动同步新密码到 VDSSO 凭据存储，旧密码已失效，导致 `0xc000006d`。
- **修复建议**：
  1. 立即处理：在虚拟机内手动输入新密码登录一次，触发凭据更新（新版会出现 `credential is changed`）。
  2. 长期处理：在 VDC 策略中勾选"保持和 VDI 密码一致"选项（5.6.0+ 支持），后续用户改密码后系统自动同步。
- **验证方法**：重新登录后查 vdsso.log，确认 `m_dwCredentialFlag` 从 0 变非 0，新版出现 `credential is changed`，最终 `login success`。

### 场景C：域控不可达（VDSSO 组件正常）

- **客户描述**：虚拟机重启后 SSO 异常，或域用户登录失败但本地用户可以。
- **日志证据**：
  - `CSSOCredential::ReportResult, Status:0xc000005e`
  - Win32 错误码 `1311`（ERROR_NO_LOGON_SERVERS）
  - VDSSO 流程正常：`auto SSO login` → `Provider auto login` → `ReportResult`（整个 SSO 链路完整，仅最终域认证失败）
  - `m_dwCredentialFlag:非0`（凭据有效）
- **根因**：Windows 系统层问题，VDSSO 组件自身工作正常。常见底层原因：
  1. TCP 端口耗尽（Windows Tcpip Event ID 4227，TIME_WAIT 堆积）
  2. DNS 解析故障（无法解析域控域名）
  3. 防火墙拦截 RPC/LDAP 端口（135/389）
  4. 域控 NetLogon 服务异常（Windows NETLOGON Event ID 5719）
- **修复建议**：触发第五阶段 Windows 深度排查联动（调用 `win-logs-analyzer`），交叉验证：
  1. 检查 Windows System.evtx 中 Tcpip 4227 事件
  2. 检查 NETLOGON 5719 事件
  3. 检查 GroupPolicy 7017 事件
  4. `ping 域控IP`、`nslookup 域控域名`、`telnet 域控IP 135/389`
- **验证方法**：修复底层网络问题后，`ping 域控IP` 通 + `nltest /dsgetdc:域名` 返回域控信息 + 重新登录 vdsso.log 显示 `Status:0x0` + `login success`。

### 场景D：安全软件拦截 VDSso.dll

- **客户描述**：每次都要手动输入密码，无明确错误码，自动登录从未生效。
- **日志证据**：
  - `backup username failed : param is invalid!`（重复出现，且非首次登录）
  - 无其他明确错误码（无 `Status:0xc000006d` 等）
  - 杀软/EDR 日志中有拦截 `VDSso.dll` 或 `LogonUI.exe` 加载的记录
  - 可能无 `auto SSO login` / `Provider auto login` 日志（DLL 加载即被拦截）
- **根因**：安全软件（杀软/EDR）拦截了 `VDSso.dll` 或 `LogonUI.exe` 的加载，导致 VDSSO 组件无法正常工作，凭据无法备份/读取。
- **修复建议**：将 `VDSso.dll`（`C:\Windows\System32\VDSso.dll`）和 `LogonUI.exe`（`C:\Windows\System32\LogonUI.exe`）添加到杀软/EDR 白名单或信任名单。
- **验证方法**：重新登录后查 vdsso.log，确认无 `backup username failed : param is invalid!`，出现 `auto SSO login` + `login success`，自动登录恢复。

### 场景E：密码策略冲突导致同步失败

- **客户描述**：勾选了"保持和 VDI 密码一致"，但仍需手动输入密码，密码同步不成功。
- **日志证据**：
  - rvlagent.log 中出现 `同步失败` + 错误码 `0x800708C5`（密码不符合策略）
  - vdsso.log 中 `Status:0xc000006d`（同步失败后凭据仍为旧密码）
- **根因**：VDI 密码不符合 Windows 本地密码策略（长度不足/复杂度不够/与历史密码重复）。勾选"保持一致"后，系统尝试将 Windows 密码改为 VDI 密码，但因策略不符被拒绝，同步失败，密码未更新。
  - 注意：VDI 域用户登录 VDI，虚拟机内部是 Windows 本地账户时，也会同步域控密码给 Windows，需确认域控密码策略。
- **修复建议**：检查 `secpol.msc` → 账户策略 → 密码策略，确认 VDI 密码符合：
  1. 密码最小长度
  2. 密码必须符合复杂性要求（大小写+数字+符号）
  3. 密码最长期限
  4. 强制密码历史（不能与最近 N 次密码重复）
- **验证方法**：修改 VDI 密码使其符合策略后，重新登录查 rvlagent.log，确认无 `同步失败`，密码已同步；vdsso.log 显示 `login success`。

### 场景F：用户不能更改密码导致同步失败

- **客户描述**：勾选了"保持和 VDI 密码一致"，但同步失败，每次仍需手动输入。
- **日志证据**：
  - rvlagent.log 中出现 `同步失败` + 错误码 `0x80070005`（拒绝访问/权限不足）
  - vdsso.log 中 `Status:0xc000006d`（同步失败后凭据仍为旧密码）
- **根因**：虚拟机内 Windows 用户属性勾选了"用户不能更改密码"，导致"保持和 VDI 密码一致"功能尝试修改密码时被拒绝（权限不足），同步失败。
- **修复建议**：在虚拟机内 `compmgmt.msc` → 本地用户和组 → 用户 → 属性 → 取消勾选"用户不能更改密码"。
- **验证方法**：取消勾选后重新登录，查 rvlagent.log 确认 `同步失败` 消失，密码同步成功；vdsso.log 显示 `login success`。

### 场景G：Credential Provider 冲突

- **客户描述**：登录界面加载很慢，自动登录偶尔失效（时而成功时而失败）。
- **日志证据**：
  - vdsso.log 显示自动登录偶尔成功（`login success`）偶尔失败（`0xc000006d` 或无 `auto SSO login`）
  - 注册表 `HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Authentication\Credential Providers` 下存在多个 Provider 项（除 VDSSO 外还有第三方指纹/人脸识别等）
  - 登录界面加载时间明显变长（日志时间戳间隔大）
- **根因**：多个 Credential Provider 冲突，第三方 Provider 抢占登录界面或干扰 VDSSO 的凭据提供流程，导致自动登录不稳定。
- **修复建议**：
  1. 在注册表 `HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Authentication\Credential Provider Filters` 下查看当前使用的凭证。
  2. 在 `HKEY_CLASSES_ROOT\CLSID\XXXX` 下找到冲突的凭证文件（第三方 Provider 的 DLL）。
  3. 将冲突的 Provider DLL 重命名（如 `xxx.dll` → `xxx.dll.bak`）后重启虚拟机，系统将不使用此凭证。
- **验证方法**：重启后登录界面加载速度恢复正常 + 自动登录稳定成功（连续多次登录均 `login success`），无间歇失败。

---

## 工具调用参考

| 操作 | 工具 | 说明 |
|------|------|------|
| 读取日志文件 | `Read(file_path)` | 读取完整日志内容 |
| 搜索关键模式 | `Grep(pattern)` | 批量搜索关键日志行 |
| 查找文件 | `Glob(pattern)` | 确认日志文件存在 |
| 创建报告目录 | `Bash(mkdir -p)` | 创建输出目录 |
| 写入 Markdown 报告 | `Write(file_path_md, content_md)` | 写入 Markdown 文件 |
| 写入 HTML 报告 | `Write(file_path_html, content_html)` | 写入 HTML 文件 |

---