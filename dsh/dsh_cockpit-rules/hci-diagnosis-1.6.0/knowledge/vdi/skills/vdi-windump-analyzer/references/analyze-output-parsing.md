# `!analyze -v` 输出解析与调用栈解析思路

> 本文档由 `vdi-windump-analyzer` 在**需要理解 `!analyze -v` 字段或读调用栈时动态检索**，不要预读或全量加载。
>
> **适用范围**：用户态 dump 的异常字段解析；蓝屏 dump **只用于取 BugCheck 码与参数**。蓝屏点定位一律以 `patterns-bsod.md` 的逐线程看栈为准。

---

## 一、`!analyze -v` 关键字段解读

### 用户态崩溃字段

| 字段 | 含义 | 怎么用 |
|---|---|---|
| `EXCEPTION_CODE` | 异常代码 | 判断崩溃类型（见下表） |
| `EXCEPTION_ADDRESS` | 崩溃发生的内存地址 | `u <addr>` 反汇编；`!address <addr>` 查合法性 |
| `FAULTING_IP` | 崩溃指令指针（Rip） | 定位崩溃指令；`ln <FAULTING_IP>` 反查模块+偏移 |
| `STACK_TEXT` | 调用栈文本 | 逐帧解析，Frame 0 为崩溃点 |
| `FAILURE_BUCKET_ID` | 故障分类桶 ID | 可用于跨 dump 归类（相同桶 ID 通常是同类问题） |
| `PROCESS_NAME` / `PID` | 崩溃进程 | 确认目标进程 |
| `MODULE_NAME` / `IMAGE_NAME` | 崩溃模块 | 定位故障模块 |

### 用户态异常代码速查

| 代码 | 含义 |
|---|---|
| 0xC0000005 | ACCESS_VIOLATION（访问违规） |
| 0xC00000FD | STACK_OVERFLOW（栈溢出） |
| 0xC000001D | ILLEGAL_INSTRUCTION（非法指令） |
| 0xC0000135 | DLL_NOT_FOUND（DLL 未找到） |
| 0xC0000139 | ENTRY_POINT_NOT_FOUND（入口点未找到） |
| 0xC0000409 | STACK_BUFFER_OVERRUN（栈缓冲区溢出 / GS 检查失败） |
| 0x80000003 | BREAKPOINT（断点） |
| 0x80000004 | SINGLE_STEP（单步执行） |

### 蓝屏字段（只取不用结论）

| 字段 | 用途 |
|---|---|
| `BugCheck` 码 | 判定蓝屏类型，查 `patterns-bsod.md` |
| `Arg1~Arg4` | BugCheck 参数，含义因码而异 |
| `DumpType` | Kernel Dump / Complete Dump / Minidump / Triagedump |
| `Probably caused by` | **仅作线索**（驱动名），不作结论 |

---

## 二、调用栈解析思路

### 读取顺序
从下往上读（主调函数在底部），但**Frame 0 是崩溃发生的位置（最重要）**。

### 关注点
- **Frame 0**：崩溃点，最重要
- **系统 DLL**（`ntdll.dll` / `kernel32.dll` / `ntoskrnl.exe` 等）：通常不是根因
- **自定义模块 / 第三方驱动**：重点关注，很可能是根因所在
- **栈中重复出现的函数**：提示递归或循环调用

### 符号解析
- 有 PDB：可见函数名和行号
- 无 PDB：只能看到 `模块名+偏移`（如 `xxx+0x1a3`）
- `x <module>!*` 列出模块所有符号
- 蓝屏场景驱动 PDB 通常缺失 → 结论以模块名+调用栈为主，不追求行号

### 常见问题

| 现象 | 原因 | 处理 |
|---|---|---|
| 栈展开失败（栈不完整/乱序） | 寄存器被破坏 | 标注"栈展开失败"，改用 `~*kv` 多线程交叉验证 |
| 显示模块名但无函数名 | `_NT_SYMBOL_PATH` 不正确 / 符号未加载 | 通过 windbg-mcp `reload_symbols` 或 `.reload /f <module>` 重试 |
| 调用栈被截断 | 栈空间不足 / 输出截断 | `.kframes` 调整帧数；或按进程分批取栈 |

### 关键命令
- `k` — 标准调用栈
- `kb` — 带参数
- `kP` — 带参数与返回值
- `kn` — 带帧号
- `~* kv` — 所有线程调用栈（死锁/蓝屏排查主力）

---

## 三、解析纪律

1. **字段是线索不是结论**：`Probably caused by` / `FAILURE_BUCKET_ID` 只用于缩小范围，最终结论要回到具体栈帧与内存证据。
2. **符号缺失要标注**：无法取得函数名/行号时写 `"驱动 PDB 不完整"` 或 `"符号未加载"`，不得用 `strings` 猜函数名充当结论。
3. **蓝屏不走本文件的 `STACK_TEXT`**：蓝屏点的 `STACK_TEXT` 是收尾栈，见 `patterns-bsod.md`。