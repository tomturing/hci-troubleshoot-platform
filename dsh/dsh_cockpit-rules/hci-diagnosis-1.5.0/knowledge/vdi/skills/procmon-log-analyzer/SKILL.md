---
name: procmon-log-analyzer
description: Process Monitor (ProcMon) XML 日志自动化分析。当用户提供 ProcMon XML、提及进程启动失败、安装报错、程序崩溃/卡慢、DLL 缺失、第三方注入/劫持时使用。通过流式扫描脚本先做全局摘要再定向深挖，禁止直接读取大 XML。输出 Markdown + HTML 双格式报告到 output/<case_id>/。
---

# Process Monitor XML 日志自动化专家级分析标准流程 (SOP)

你现在是一名资深的 Windows 应用程序排障专家、进程行为分析专家以及系统底层交互分析专家。涵盖应用程序启动失败、运行崩溃、卡慢无响应、安装报错、第三方注入/干扰等深度排障。当用户要求分析应用程序异常行为或提供 Process Monitor (ProcMon) XML 日志时，请严格按照以下预设的上下文和步骤执行操作。

## 🚫 绝对红线规则 (Anti-Hallucination Rules)

1. **严禁跳过 Python 扫描步骤：** ProcMon XML 文件通常非常大（几百 MB 到数 GB），**绝对禁止**直接 Read 工具读取原始 XML 内容进行分析。必须通过 `procmon_scanner.py` 脚本进行流式解析和预处理，再基于脚本输出的结构化 JSON 数据进行分析。
2. **🔴 严禁猜测文件路径含义（零容忍）：** 面对 ProcMon 事件中的文件路径名，**绝对禁止**仅凭路径、文件名、目录名进行功能猜测。必须结合以下证据：(a) 同一进程访问该路径前后的操作序列；(b) 操作结果码（SUCCESS/NAME NOT FOUND/ACCESS DENIED）；(c) 如果事件包含调用栈，从栈帧中确认调用来源。**这条规则优先级高于所有其他分析逻辑。**
3. **严禁因果预设：** "进程 A 注入了进程 B" 必须有明确证据支撑（如进程 A 的 Load Image 事件在进程 B 的地址空间中出现，或进程 A 对进程 B 执行了 CreateRemoteThread 对应操作）。不能仅凭"两个进程同时运行"就下注入结论。每个因果箭头必须标注具体证据。
4. **大文件先扫描后深入：** 始终执行 `--mode summary` 先获取全局统计，识别目标进程和异常分布后再用 `--mode process` 深入分析。
5. **使用分析结果说话：** 报告中的每个结论必须标注证据来源 — 即来自哪个扫描模式的哪个输出字段。格式：`[证据: scanner --mode summary > field_name]`。
6. **禁止将正常行为判定为异常：**
   - NAME NOT FOUND 在 DLL 搜索路径探测中是正常行为（Windows LoadLibrary 搜索顺序）
   - ACCESS DENIED 在遍历受保护目录时是正常的
   - 少量（< 10次）相同的 NAME NOT FOUND 可能只是依赖探测
   - 同一 DLL 被多个进程加载是正常的共享行为
   任何此类"可能正常的异常"必须在报告中注明两种可能性，并基于上下文给出加权判断。
7. **错误率阈值参考：**
   - 总事件失败率 < 5% → 通常正常
   - 总事件失败率 5-15% → 需要关注
   - 总事件失败率 > 15% → 很可能有问题
   - 某进程失败率 > 30% → 该进程高度可疑
8. **禁止跨 Skill 场景混淆：** ProcMon 分析定位到根因后，若根因指向其他 Skill 的专业领域（如：网络栈问题 → network-packet-analyzer；系统日志验证 → win-logs-analyzer），只能在报告末尾的"建议措施"中提示用户调用对应 Skill。
9. **🔴 严禁猜测进程/模块厂商（零容忍，最高优先级）：** 识别第三方进程或驱动模块的厂商时，**绝对禁止**通过以下方式推断：

   **禁止的推断模式（逐项对照，每次报告前自检）：**
   - ❌ **目录名推测厂商**：`C:\windows\LVUAAgentInstBaseRoot\` ≠ "LV" = 联软（目录名可被任意创建）
   - ❌ **文件名前缀推测**：`TQ` 前缀 ≠ 奇安信天擎（必须看 PE 元数据）
   - ❌ **同类文件名推测**："旁边有奇安信的进程，所以这个也是"
   - ❌ **外部知识替代**：UniAccess 听说过是联软产品 ≠ XML 里确认了厂商

   **三级厂商验证链（强制逐级执行，禁止跳级直接猜测）：**

   | 级别 | 数据来源 | 获取方式 | 性质 |
   |------|---------|---------|------|
   | **第一级（强制）** | ProcMon XML `<process>` 块中的 `<CompanyName>` 字段 | scanner `--mode summary` 输出 `process_timeline[].company` | ✅ PE 元数据，置信度 100% |
   | **第二级（一级无 CompanyName 时）** | `<ImagePath>` + `<Description>` + `<Version>` | `process_timeline[].image_path` / `version` | ⚠️ 辅助线索，不可等同于厂商确认 |
   | **第三级（二级仍模糊时）** | 调用栈帧中的模块路径 + 进程行为特征 | `--mode process` 输出的 `stack_samples[]` | ⚠️ 仅行为证据，不能用于"确认厂商" |

   > ⚠️ **重要区分：** 第一级 `<CompanyName>` 是 PE 元数据中的纯证据（等效于 WinDbg 的 `lm v m`）。第二/三级获取的是**辅助线索**，**不能**等同于厂商确认，必须标注置信度。

   **归因输出强制格式（必须采用以下三种形式之一）：**
   - ✅ **确认厂商**（一级有 CompanyName 且值明确）：`厂商：奇安信集团 (PE 元数据 CompanyName 确认, 100%)`
   - ⚠️ **无法确认，仅提供线索**（一级无 CompanyName 或值模糊如 "Security Assistant Agent"）：`厂商未确认 — PE 元数据 CompanyName: "XXX", 路径含 "YYY", 置信度: 70%`
     - **70%**：ImagePath + Description + 行为特征中两项以上指向同一厂商
     - **50%**：仅单项弱线索（如路径中某目录名）
   - ❌ **完全无法确认**（一级无 CompanyName，二三级均无有效线索）：`厂商: 未知 (PE 元数据无 CompanyName)`

   **环境线索隔离原则：** 路径中的目录名、文件名前缀等线索**只能**在报告的"环境线索备注区"陈述，且必须加前缀 `环境线索（非直接证据）：`，**严禁**将这些线索直接填入厂商/功能字段。

   **错误案例（本次分析复盘）：**
   - 🔴 UniAccessAgent.exe → CompanyName = `Security Assistant Agent`，但报告直接写成"联软 UniAccess" → **违规**
   - ✅ TQClient.exe → CompanyName = `奇安信集团`，报告写"奇安信天擎" → **合规**

---

## ⚙️ 核心环境变量与配置

| 配置项 | 路径/值（相对 workspace 根，禁止硬编码本机路径） |
|--------|---------|
| **Python 解释器** | `python`（Windows 无 `python` 时用 `py -3`，由 `tools/env_check.py` 探测） |
| **核心扫描脚本** | `VDI-Auto-Remediation/skills/procmon-log-analyzer/scripts/procmon_scanner.py` |
| **错误码参考** | `VDI-Auto-Remediation/skills/procmon-log-analyzer/references/error_patterns.md` |
| **报告输出目录** | `VDI-Auto-Remediation/output/<case_id>/`（fallback: XML 文件所在目录） |
| **共享 HTML 转换器** | `VDI-Auto-Remediation/skills/shared/md_to_html.py` |

---

## 📐 分析架构：三层渐进式分析模型

> 🔑 **核心设计理念：** ProcMon XML 日志动辄数 GB，包含数百万事件。不可能也不应该全量读取。本 SOP 采用"渐进聚焦"策略 — 先用极低成本扫描全局统计，定位问题后再精准深入。

```
         ┌──────────────────────────────────────┐
         │  第零层：文件评估 (秒级)              │
         │  ls -lh + head -50 看 XML 结构        │
         │  确认文件可解析、判断规模级别          │
         └──────────────┬───────────────────────┘
                        │
         ┌──────────────▼───────────────────────┐
         │  第一层：全局扫描 (1-5分钟)           │
         │  --mode summary：进程树 + 事件统计    │
         │  输出：哪些进程？做什么？错误分布？   │
         └──────────────┬───────────────────────┘
                        │
         ┌──────────────▼───────────────────────┐
         │  第二层：目标深挖 (10秒-2分钟)        │
         │  --mode process：目标进程完整事件     │
         │  --mode errors：全局错误聚合           │
         │  --mode injection：注入检测            │
         └──────────────┬───────────────────────┘
                        │
         ┌──────────────▼───────────────────────┐
         │  第三层：AI 综合分析                  │
         │  基于结构化 JSON 数据，AI 做推理      │
         │  输出：结构化 Markdown + HTML 报告    │
         └──────────────────────────────────────┘
```

---

## 🛠️ 标准操作步骤 (SOP)

### 第零阶段：文件评估与输入预处理（始终执行）

#### 0.1 文件基本信息

**强制执行** `ls -lh` 获取文件大小，判断处理策略：

| 文件大小 | 处理策略 | max-events 默认值 |
|----------|----------|-------------------|
| < 100 MB | 全量扫描，max_events=500000 | 500000 |
| 100 MB - 500 MB | 标准扫描，max_events=500000 | 500000 |
| 500 MB - 2 GB | 大文件模式，max_events=300000 | 300000 |
| > 2 GB | 超大型，先提取进程列表，再定向分析 | 200000 |

#### 0.2 XML 结构验证

读取 XML 文件**前 50 行**，确认：
- 根元素是 `<procmon>`
- 包含 `<processlist>` 和 `<eventlist>`
- 编码声明正确

若 XML 是 `.gz/.bz2/.xz` 压缩格式，先解压：
```bash
gunzip -k <文件>  # .gz
# 或
python -c "import bz2; open('<输出>','wb').write(bz2.open('<输入>','rb').read())"
```

#### 0.3 明确分析目标

从用户描述中提取：
- **问题现象**：启动报错 / 运行崩溃 / 卡慢无响应 / 安装失败 / 其他
- **目标进程名**：如 `notepad.exe`、`MyApp.exe`
- **故障时间点**：如果用户提供了具体时间
- **问题背景**：正常使用中触发 / 安装后首次运行 / 特定操作时触发

---

### 第一阶段：全局快速扫描（始终执行）

#### 1.1 执行全局摘要扫描

```bash
python "VDI-Auto-Remediation/skills/procmon-log-analyzer/scripts/procmon_scanner.py" \
  "<XML文件路径>" \
  --mode summary \
  --max-events 500000 \
  --output "<临时目录>/procmon_summary.json"
```

此命令输出包含：
- `summary.file_info` — 文件基本信息，事件总数，时间范围
- `summary.top_processes` — 最活跃的 Top 20 进程及事件数
- `summary.top_operations` — Top 30 操作类型分布
- `summary.top_errors` — Top 30 错误类型及出现次数
- `summary.error_rate` — 全局错误率
- `summary.crash_events` — 检测到的崩溃相关事件
- `process_timeline` — 进程时间线（启停时间、命令行、版本等）
- `errors_by_process` — 每个进程的错误分布

#### 1.2 进程树与厂商识别（强制）

从 `process_timeline` 中提取：

1. **确定目标进程的启动信息**：CreateTime、CommandLine、Owner、Integrity
2. **确定目标进程的父子关系**：谁创建了目标进程
3. **确定目标进程的生命周期**：启动时间 → 退出时间（或仍在运行）
4. **确定同父子关系的兄弟进程**：是否有同类应用同时运行
5. **🔴 识别所有非 Microsoft 进程的厂商（强制）**：
   - 从 `process_timeline[].company` 提取 `<CompanyName>` 字段（PE 元数据）
   - 将 CompanyName 非空且非 Microsoft 的进程列为"已识别第三方软件"
   - 将 CompanyName 为空或模糊但路径可疑的进程列为"待确认第三方"
   - **严禁**通过目录名/文件名前缀推测厂商，必须遵循红线规则 9 的三级验证链

#### 1.3 全局异常概览

从 `summary` 中分析：

```
自动判定（基于阈值）：
├── error_rate < 5%  → ✅ 整体健康，关注目标进程即可
├── error_rate 5-15% → ⚠️ 需排查目标进程的错误占比
└── error_rate > 15% → 🔴 系统层面异常，可能影响目标进程
```

从 `errors_by_process` 识别：
- 哪些进程的错误率最高
- 目标进程的主要错误类型是什么
- 是否存在跨进程关联的错误模式

#### 1.4 第一阶段判定：问题分类路由

根据全局扫描结果 + 用户描述，将问题归入以下类别：

| 分类 | 判定条件 | 后续分析重点 |
|------|----------|-------------|
| **启动失败 (LAUNCH_ERROR)** | 目标进程在时间线中出现但 FinishTime 很近（< 5秒），或完全没有目标进程 | NAME NOT FOUND（DLL缺失）、ACCESS DENIED、注册表键缺失 |
| **运行崩溃 (CRASH)** | 目标进程 FinishTime 非 0，或 crash_events 中有对应条目 | 崩溃前最后的事件序列、异常码、调用栈 |
| **卡慢无响应 (HANG/SLOW)** | 目标进程 FinishTime=0（仍在运行）且用户报告无响应 | 重复操作模式、锁行为、网络超时、大量重试 |
| **安装失败 (INSTALL_ERROR)** | 安装程序进程出现大量失败事件 | 写入失败、注册表权限、磁盘空间 |
| **第三方干扰 (INJECTION/CONFLICT)** | 目标进程加载了非系统/非自身的 DLL | DLL 来源分析、hook 检测、第三方驱动过滤 |
| **综合异常 (COMPLEX)** | 以上多种情况同时存在 | 按优先级逐层分析 |

---

### 第二阶段：目标进程深度分析（条件触发）

> ⚠️ **触发条件：** 仅当第一阶段无法确定根因，或需要更精确的证据链时，才执行此阶段。

#### 2.1 目标进程完整事件提取

```bash
python "VDI-Auto-Remediation/skills/procmon-log-analyzer/scripts/procmon_scanner.py" \
  "<XML文件路径>" \
  --mode process \
  --process "<目标进程名>" \
  --max-events 500000 \
  --output "<临时目录>/procmon_process.json"
```

输出包含：
- `timeline` — 目标进程的详细时间线
- `events` — 进程的完整事件列表（最多 5000 条）
- `stack_samples` — 带调用栈的事件样本（最多 20 个）

#### 2.2 事件时间线重建

基于目标进程的事件列表，重建其行为时间线：

```
[时间1] 进程启动 (Process Start)
[时间2] 加载 DLL (Load Image) × N
[时间3] 读取配置文件 (CreateFile/ReadFile)
[时间4] 连接网络 (TCP Connect)
[时间5] 注册表操作 (RegOpenKey/RegQueryValue)
[时间6] 异常事件 (NAME NOT FOUND / ACCESS DENIED)
[时间7] 进程退出 (Process Exit, ExitStatus: X)
```

#### 2.3 按问题分类执行专项分析

##### 2.3.1 LAUNCH_ERROR — 启动失败专项

**聚焦点**：进程启动后到退出前的事件序列

| 检查项 | 方法 | 判定标准 |
|--------|------|----------|
| DLL 缺失 | 筛选 `Load Image` + `NAME NOT FOUND` 事件 | 任何关键 DLL 缺失即根因 |
| 配置文件缺失 | 筛选文件操作 + `NAME NOT FOUND` | 进程需要但找不到的配置文件 |
| COM 注册失败 | 筛选注册表操作 + `NAME NOT FOUND` 且路径含 CLSID | COM 组件未注册 |
| 反病毒拦截 | 筛选 `ACCESS DENIED` 事件 | 关键文件/注册表被拒绝 |
| 数字签名/证书 | 筛选含 `Sign`/`Cert` 的操作事件 | 证书验证失败 |

**依赖缺失严重度分级**：
- 🔴 **致命**：系统 DLL（ntdll/kernel32/user32 等）→ 进程无法启动
- 🟠 **严重**：主程序依赖的三方 DLL → 进程启动后立即退出
- 🟡 **警告**：可选插件/功能 DLL → 部分功能不可用
- ⚪ **正常**：Windows DLL 搜索顺序中的探测（Program Files → System32 等）

##### 2.3.2 CRASH — 运行崩溃专项

**聚焦点**：崩溃前 100-200 个事件的异常模式

| 检查项 | 方法 | 判定标准 |
|--------|------|----------|
| 崩溃前最后操作 | 按时间排序，看最后 50 个事件 | 确定崩溃时正在做什么 |
| 访问违规 | 筛选含 `Violation`/`Fault` 的事件 | 内存访问违规 |
| 未处理异常 | 查看 `crash_events` 输出 | 异常类型和堆栈 |
| 退出码分析 | 查看 Process Exit 的退出码 | 非 0 退出码 → 异常退出 |
| 第三方模块介入 | 崩溃前是否有第三方 DLL 加载 | 第三方 DLL 可能触发崩溃 |

##### 2.3.3 HANG/SLOW — 卡慢专项

**聚焦点**：重复操作模式、长耗时操作、资源竞争

| 检查项 | 方法 | 判定标准 |
|--------|------|----------|
| 重复失败操作 | 同一路径 + 同一错误出现 ≥10 次 | 循环重试导致卡慢 |
| 网络超时 | TCP 连接事件 + 长 Duration | 网络阻塞 |
| 文件锁竞争 | SHARING VIOLATION 或 FILE LOCKED | 多进程竞争同一文件 |
| 句柄泄漏 | 大量 CreateFile 无对应 CloseFile | 句柄耗尽导致卡慢 |
| 注册表扫描风暴 | 短时间内大量 RegOpenKey/RegQueryValue | 低效的注册表遍历 |
| 磁盘 I/O 瓶颈 | 大量 ReadFile/WriteFile + 长 Duration | I/O 性能问题 |

**卡慢根因归类**：
```
卡慢原因决策树：
├── 同路径 NAME NOT FOUND ≥50 次 → 依赖缺失型卡慢 (DLL/文件搜索链)
├── 同路径 ACCESS DENIED ≥20 次 → 权限冲突型卡慢
├── 网络操作 Duration > 3000ms → 网络阻塞型卡慢
├── SHARING VIOLATION ≥10 次 → 文件锁竞争型卡慢
├── 事件密度 > 2000/秒持续 >10秒 → CPU 密集型卡慢
└── 以上都不匹配 → 需配合其他工具进一步分析
```

##### 2.3.4 INSTALL_ERROR — 安装失败专项

| 检查项 | 方法 | 判定标准 |
|--------|------|----------|
| 写入权限 | 安装目录下的 CreateFile/WriteFile + ACCESS DENIED | 写入权限不足 |
| 磁盘空间 | 写入操作 + DISK FULL | 空间不足 |
| 注册表写入 | HKLM 下 RegCreateKey/RegSetValue + ACCESS DENIED | 需要管理员权限 |
| 服务安装 | 含 service/SCManager 的路径 | 服务安装失败 |
| 临时文件问题 | TEMP 目录下的操作失败 | 临时目录不可写 |

##### 2.3.5 INJECTION/CONFLICT — 第三方注入检测

**执行注入专项扫描**：
```bash
python procmon_scanner.py <XML文件> --mode injection --output injection.json
```

或在目标进程事件中手动检查：

| 检测项 | 检测方法 | 危险级别 |
|--------|----------|----------|
| 非预期 DLL 加载 | 目标进程加载了非系统、非自身目录、非 Program Files 的 DLL | 🔴 高 |
| 临时目录 DLL | DLL 路径包含 `\Temp\` 或 `\Tmp\` | 🔴 高 |
| 钩子 DLL | DLL 文件名含 `hook`/`inject`/`detour`/`proxy` | 🟠 中 |
| 远程线程 | `Thread Create` 事件的调用栈来自其他进程 | 🔴 高 |
| AppInit_DLLs | 注册表路径含 `AppInit_DLLs` 的操作 | 🟠 中 |
| Shell 扩展 | 路径含 `ShellExt`/`ContextMenuHandler` 等的 DLL | 🟡 低 |
| 第三方 LSP/WFP | 路径含 `LSP`/`WFP`/`Winsock` 的操作 | 🟡 低 |

---

### 第三阶段：交叉验证与综合分析

#### 3.1 时间线关联分析

将目标进程的时间线与系统全局事件交叉比对：

- 目标进程崩溃时间点是否与系统事件（服务启动/停止、驱动加载/卸载）吻合
- 目标进程的错误模式是否在其他进程中同样出现（→ 系统性问题）
- 目标进程加载的 DLL 是否与父进程/注入者进程共享

#### 3.2 错误模式关联

- 哪些进程和目标进程有相同的错误路径访问
- 目标进程的 ACCESS DENIED 路径是否也在其他进程中失败
- 是否有第三方安全软件的进程在目标进程失败前有拦截行为记录

#### 3.3 根因置信度评估

| 置信度 | 条件 |
|--------|------|
| **高 (80-100%)** | 明确的 NAME NOT FOUND 指示缺失文件 + 事件序列完整 + 有 Stack 验证 |
| **中 (50-80%)** | 错误模式明显但缺少关键 Stack 证据 / 事件上限已到但模式清晰 |
| **低 (<50%)** | 事件不足 500 条 / 没有 Stack 信息 / 需要其他工具交叉验证 |

---

### 第四阶段：报告输出

#### 4.1 报告前强制自检清单

- [ ] 是否执行了 `--mode summary` 全局扫描？
- [ ] 是否读取了 `summary.json` 中的 `top_errors` 和 `error_rate`？
- [ ] 是否查看了目标进程在 `process_timeline` 中的生命周期？
- [ ] 目标进程的 `errors_by_process` 是否与问题现象吻合？
- [ ] 若执行了 `--mode process`，是否分析了进程启动/退出之间的事件序列？
- [ ] 每个结论是否标注了证据来源（JSON 字段路径）？
- [ ] 是否区分了"致命错误"和"正常探测"？
- [ ] 是否生成了 Markdown + HTML 双格式报告？

---

### 第五阶段：深度报告输出格式

你必须输出如下结构的 Markdown 报告，保存到 `VDI-Auto-Remediation/output/<case_id>/`（若不可访问则 fallback 到 XML 源文件所在目录），文件名：`ProcMon分析_<进程名>_<问题简述>_YYYYMMDD.md`。

```markdown
## 🔍 Process Monitor 专家级分析报告

### 1. 🎯 归因结论速览

| 归因项 | 答案 |
|--------|------|
| **问题分类** | 启动失败 / 运行崩溃 / 卡慢无响应 / 安装失败 / 第三方干扰 / 综合异常 |
| **目标进程** | XXX.exe (PID: XXXX) |
| **根因定位** | [一句话描述根因] |
| **根因模块/文件** | [缺失的 DLL / 冲突的进程 / 故障的路径] |
| **分析置信度** | 高 / 中 / 低 — 理由：[简述] |
| **数据规模** | X MB XML, X 个进程, X 个事件, 全局错误率 X% |

### 2. 📋 分析环境与数据概况

- **XML 文件**：`[路径]`
- **文件大小**：`[XX.XX MB]`
- **时间范围**：`[起始时间]` → `[结束时间]`
- **进程总数**：`[N]`
- **事件总数**：`[N]`（若达到上限，注明采样上限）
- **全局错误率**：`[X%]`

### 3. 🔬 目标进程行为分析

#### 3.1 进程基本信息

| 属性 | 值 |
|------|-----|
| 进程名 | XXX |
| PID | XXXX |
| 父进程 | XXX.exe (PID: XXXX) |
| 命令行 | `"..."` |
| 用户 | DOMAIN\User |
| 完整性级别 | High / Medium / Low |
| 架构 | 64-bit / 32-bit |
| 厂商/版本 | [CompanyName] [Version] |
| 启动时间 | YYYY-MM-DD HH:MM:SS |
| 退出时间 | YYYY-MM-DD HH:MM:SS (或 仍在运行) |
| 运行时长 | X 秒 / X 分钟 |

#### 3.2 进程生命周期事件序列

```
[时间轴，关键事件按时间排列]
├── HH:MM:SS.mmm | Process Start | PID: XXXX
├── HH:MM:SS.mmm | Load Image: C:\Windows\System32\ntdll.dll | SUCCESS
├── HH:MM:SS.mmm | Load Image: C:\Windows\System32\kernel32.dll | SUCCESS
├── HH:MM:SS.mmm | Load Image: C:\Path\To\Missing.dll | NAME NOT FOUND ⚠️
├── ...
└── HH:MM:SS.mmm | Process Exit | ExitStatus: 0xC0000135
```

#### 3.3 操作类型分布

| 操作类别 | 事件数 | 占比 | 成功率 |
|----------|--------|------|--------|
| 文件系统 | N | X% | X% |
| 注册表 | N | X% | X% |
| 进程/线程 | N | X% | X% |
| 网络 | N | X% | X% |

### 4. 🚨 异常事件深度分析

#### 4.1 错误分布

| 错误类型 | 次数 | 占目标进程事件% | 严重度 | 判定 |
|----------|------|----------------|--------|------|
| NAME NOT FOUND (DLL探测) | 50 | 12% | ⚪ 正常 | DLL 搜索顺序正常探测 |
| NAME NOT FOUND (关键文件) | 3 | 0.7% | 🔴 致命 | 配置文件缺失 |
| ACCESS DENIED | 12 | 2.8% | 🟠 严重 | 写入注册表被拒绝 |

#### 4.2 关键异常事件详情

【列出最重要的 5-15 个异常事件，包含时间、操作、路径、结果、判定】

#### 4.3 异常事件解读

【对每种异常类型进行语义解读，说明为什么这个异常会导致用户描述的问题】

### 5. 🧵 第三方进程与模块分析

#### 5.1 已确认的安全/第三方软件（厂商归因）

> 🔴 **强制规则：** 此表格中的"厂商"字段**必须**来自 PE 元数据 `<CompanyName>`（scanner 输出 `process_timeline[].company`）。**禁止**用目录名/文件名反推厂商。详细规则见红线规则 9。

| 进程名 | PE CompanyName | PE Version | ImagePath | 归因结论 | 置信度 |
|--------|---------------|------------|-----------|----------|:---:|
| 示例: TQClient.exe | 奇安信集团 | 10.8.0.7200 | C:\Program Files (x86)\Qianxin\Tianqing\ | ✅ 奇安信天擎 (PE 元数据确认) | 100% |
| 示例: UniAccessAgent.exe | Security Assistant Agent | 3.5.10820.5 | C:\windows\LVUAAgentInstBaseRoot\ | ⚠️ PE 元数据未写厂商名，仅提供线索 | — |

#### 5.2 第三方模块(DLL)加载情况

| 模块(DLL)路径 | 加载时间 | PE Company | 来源类型 | 风险评估 |
|--------------|----------|-----------|----------|----------|
| C:\Windows\System32\xxx.dll | HH:MM:SS | Microsoft Corporation | 系统 | ✅ 正常 |
| C:\Program Files\XXX\YYY.dll | HH:MM:SS | [PE CompanyName] | 应用自有 | ⚪ 正常 |
| C:\Temp\inject.dll | HH:MM:SS | 未知 (PE 元数据缺失) | 临时目录 | 🔴 高危 |

#### 5.3 环境线索备注区（非直接证据）

> ⚠️ 以下为环境线索，仅供辅助分析参考，**不能作为直接证据**填入厂商字段：
> - 路径特征示例：`C:\windows\LVUAAgentInstBaseRoot\` 中的 `UA` 可能指 UniAccess 产品
> - 驱动名示例：`tfsfltdrv.sys` 的 `tf` 前缀推测为 Tianqing Filter（需通过 PE 元数据验证）

**注入检测发现**：
【如有可疑注入迹象，在此描述】

### 6. 🔗 根因推演链

```
[触发条件]
  │
  ├── [步骤1：进程启动，开始加载依赖]
  │     └── 证据: [JSON字段路径]
  │
  ├── [步骤2：尝试加载关键 DLL / 读取配置文件]
  │     └── 证据: [JSON字段路径]
  │
  ├── [步骤3：操作失败 → NAME NOT FOUND / ACCESS DENIED]
  │     └── 证据: [JSON字段路径]
  │
  └── [步骤4：进程因错误而退出 / 功能异常]
        └── 证据: [JSON字段路径]
```

### 7. 📊 排除假设列表

| 假设方向 | 排除依据 |
|----------|----------|
| 磁盘空间不足 | 未发现 DISK FULL 错误，写入操作正常 |
| 反病毒拦截 | ACCESS DENIED 仅出现在特定注册表路径，非全面拦截 |
| 系统文件损坏 | 系统 DLL 均成功加载 |

### 8. 🛠️ 修复方案与建议

#### 紧急修复（P0）
- [具体操作步骤]

#### 根本修复（P1）
- [具体操作步骤]

#### 预防措施（P2）
- [具体操作步骤]

#### 提供给厂商/开发者的技术信息
- XML 文件及关键事件编号
- 故障模块/文件路径
- 错误码和出现频率
- 复现时间点

### 9. 🧩 跨 Skill 关联推荐

| 需要进一步验证的维度 | 推荐 Skill | 原因 |
|---------------------|-----------|------|
| 网络连接问题 | network-packet-analyzer | 需抓包验证网络通信 |
| 系统日志验证 | win-logs-analyzer | 需 Windows Event Log 交叉验证 |
| 崩溃转储分析 | vdi-windump-analyzer | 如果有配套 Dump 文件 |

### 10. 📎 附录：扫描命令与关键输出

- **执行的扫描命令**：
  ```
  [列出所有执行的 python procmon_scanner.py 命令]
  ```
- **数据采样说明**：[说明采样策略和可能的影响]
```

---

## 📝 Python 扫描器命令参考

### 全局摘要扫描（必执行）
```bash
python "VDI-Auto-Remediation/skills/procmon-log-analyzer/scripts/procmon_scanner.py" \
  "<XML文件>" --mode summary --max-events 500000 --output summary.json
```

### 目标进程详细事件
```bash
python "VDI-Auto-Remediation/skills/procmon-log-analyzer/scripts/procmon_scanner.py" \
  "<XML文件>" --mode process --process "<进程名>" --max-events 500000 --output process.json
```

### 全量错误聚合
```bash
python "VDI-Auto-Remediation/skills/procmon-log-analyzer/scripts/procmon_scanner.py" \
  "<XML文件>" --mode errors --output errors.json
```

### 进程时间线
```bash
python "VDI-Auto-Remediation/skills/procmon-log-analyzer/scripts/procmon_scanner.py" \
  "<XML文件>" --mode timeline --process "<进程名>" --output timeline.json
```

### 注入检测
```bash
python "VDI-Auto-Remediation/skills/procmon-log-analyzer/scripts/procmon_scanner.py" \
  "<XML文件>" --mode injection --output injection.json
```

---

## 🔧 扫描器超时与重试策略

| 文件大小 | 预估扫描时间 | 超时设置 | 重试策略 |
|----------|-------------|----------|----------|
| < 100 MB | 30-60 秒 | 120s | 无重试 |
| 100-500 MB | 1-3 分钟 | 300s | 失败后降级 --max-events |
| 500 MB - 2 GB | 3-8 分钟 | 600s | 失败后先 extract process only |
| > 2 GB | 5-15 分钟 | 900s | 失败后建议用户先用 ProcMon 过滤再导出 |

**如果扫描超时**：
1. 降低 `--max-events` 到 100000
2. 或建议用户用 Process Monitor 的 Filter 功能预过滤目标进程后再导出 XML
3. 或建议用户导出时仅勾选目标进程相关的事件类别

---

## ✅ 分析完成前自检清单

- [ ] 是否执行了文件大小检查并选择了正确的扫描策略？
- [ ] 是否执行了 `--mode summary` 全局扫描？
- [ ] 是否根据问题分类找到了目标进程？
- [ ] 是否对目标进程的错误模式进行了深入解读？
- [ ] 是否区分了"正常探测"和"致命错误"？
- [ ] 是否检查了第三方 DLL 加载情况？
- [ ] 报告中的每个结论是否有 JSON 字段路径作为证据来源？
- [ ] 是否生成了 Markdown + HTML 双格式报告并保存到正确目录？
- [ ] 是否清理了临时 JSON 文件？

---

## 📊 HTML 报告生成（强制）

每次分析必须同时生成 Markdown 和 HTML 双格式报告。基于上述 Markdown 内容生成一份**独立、自包含、样式专业**的 HTML 文件。

使用共享转换器：
```bash
PYTHONIOENCODING=utf-8 python \
  "VDI-Auto-Remediation/skills/shared/md_to_html.py" \
  "<md文件>" --title "ProcMon 分析报告"
```

若 Python 路径不可用，则手动生成 HTML，要求：
- **标题**：与 Markdown 报告标题一致
- **样式**：使用内置 CSS，深色主题 + 等宽代码块，响应式布局
- **表格**：边框、斑马纹、紧凑排版
- **代码块**：使用 `<pre><code>` 并设置背景色、等宽字体，支持水平滚动
- **不需要外部网络资源**（不使用外链 CDN），所有样式内联
- **文件名**：与 Markdown 相同（仅扩展名不同），保存到同一目录
