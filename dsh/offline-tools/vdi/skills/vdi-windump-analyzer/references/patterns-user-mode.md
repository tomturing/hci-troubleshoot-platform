# 用户态崩溃 / 卡死模式分析经验

> 本文档由 `vdi-windump-analyzer` 在**判定为用户态 dump 时动态检索**，不要预读或全量加载。命令统一为 `windbg-mcp` 调用形式（`ExecuteExtraTool` 传 `!` 命令，或分组工具）。命令等价写法同主 SOP。
>
> 适用场景：虚拟机内 `explorer.exe` / `logonui.exe` / `dwm.exe` / 应用进程崩溃或卡死，无 BugCheck 码。

---

## 一、ACCESS_VIOLATION（0xC0000005）

### 典型特征
- 异常代码 `0xC0000005`
- 崩溃地址通常指向非法内存（0、已释放地址、越界地址）

### 分析流程
1. `!analyze -v` 取异常信息：**只取 EXCEPTION_CODE / FAULTING_IP / STACK_TEXT**（字段含义见 `analyze-output-parsing.md`）
2. `.ecxr` 切换到异常上下文
3. `u <rip>` 反汇编崩溃指令
4. `!address <addr>` 检查被访问地址是否合法
5. `kb` 看崩溃帧及上级调用（判断是空指针解引用还是已释放内存）

### 常见原因与区分
| 原因 | 区分线索 |
|---|---|
| 空指针解引用 | 访问地址接近 0（如 0x0 / 0x8 / 偏移很小）；寄存器为 0 |
| 数组越界 | 访问地址在合法模块范围内但偏移异常；栈上有循环/索引变量 |
| 使用已释放内存（UAF） | 访问地址 `!address` 显示为 Freed/不可用；同地址近期被 `!heap` 标为释放 |
| 二次释放 | 崩溃在 `ntdll!RtlFreeHeap` / `free` 栈内；堆块头已被改写 |

### 关键证据要求
结论必须落在**具体崩溃指令 + 访问地址 + 调用栈帧**三者一致上，不能只写"发生了访问违规"。

---

## 二、HEAP_CORRUPTION（堆损坏）

### 典型特征
- 异常代码常为 `0xC0000005`（访问违规），但崩溃表现为**堆元数据被破坏**
- 崩溃发生在 heap 相关函数：`ntdll!RtlpHeapHandleError` / `ntdll!RtlAllocateHeap` / `ntdll!RtlpValidateHeapEntry`
- `!heap -s` 显示堆状态异常或坏块

### 分析流程
1. `!analyze -v` 取异常信息
2. `!heap -s` 查看各堆状态概览（关注是否有 `corrupted` / 异常块）
3. `!heap -p -a <address>` 检查可疑地址的分配/释放历史（需开启 ust/htrace，未开启则标注"堆追踪未启用"）
4. `!address -summary` 看内存整体分布

### 常见原因
- 缓冲区溢出（越界写破坏相邻堆块头）
- 双重释放
- 使用已释放内存
- 不匹配的 new/delete、alloc/free（跨堆释放）
- 多线程无锁并发访问同一堆

### 判读纪律
堆损坏的**崩溃点往往不是破坏点**——真正越界写入可能发生在很早以前。若 dump 未开启堆追踪（ust），无法回溯分配/释放栈时，必须标注"堆追踪未启用，仅能定位崩溃点不能定位破坏点"，不得臆测破坏者。

---

## 三、STACK_OVERFLOW（0xC00000FD，栈溢出）

### 典型特征
- 异常代码 `0xC00000FD`
- 调用栈极深（数百层）且重复出现同一函数 → 无限/深层递归
- 或栈上分配了超大局部变量（大数组/大结构体）

### 分析流程
1. `!analyze -v` 取异常信息
2. `k` 看完整调用栈，判断是否重复出现同一函数（递归）
3. 找出递归入口帧，定位递归为何未终止
4. 若栈帧数不多但报栈溢出，检查帧内是否有超大局部变量（`dv` 看局部变量大小）

### 结论要求
必须指出是「递归未终止」还是「单帧过大」，以及触发递归/大分配的函数。

---

## 四、死锁（用户态）

### 典型特征
- 线程栈普遍很深（>10 层）
- 多个线程相互等待
- CPU 使用率为 0 或很低
- 进程运行一段时间后无响应

### 分析流程
1. **优先 `!locks`**（最准确）：查看关键区和互斥锁状态（用户态 dump 若 `!locks` 无输出，改走第 2 步全部线程栈）
2. **完整查看 `~* kv`**：分析所有线程的最后一帧
3. **检查非正常等待**：最后一帧不在正常等待函数中
4. 用户态临界区死锁：用 `~*s` + `kv` 找出等待同一 `RTL_CRITICAL_SECTION` 的线程，跟踪持有者堆栈

### 正常等待函数（最后一帧在这些函数中通常是正常的）
- `WaitForSingleObject` / `WaitForMultipleObjects`
- `NtWaitForSingleObject` / `NtWaitForMultipleObjects`
- `NtWaitForWorkViaWorkerFactory`（线程池空闲）
- `NtDelayExecution`
- `GetMessage` / `PeekMessage` / `MsgWaitForMultipleObjects`
- `select` / `WSASelectEvent`

### 可疑锁等待函数（可能在等待锁）
- `AcquireSRWLock` / `AcquireSRWLockShared` / `AcquireSRWLockExclusive`
- `RtlEnterCriticalSection` / `RtlTryEnterCriticalSection`
- `WaitForSingleObjectEx`
- `NtReleaseKeyedEvent` / `NtWaitForKeyedEvent`

### 判定规则（重要）
- **确定**：`!locks` 显示的直接信息（锁地址、持有者、等待者）
- **推断**：调用栈分析得出的结论，必须标注"可能"/"疑似"

> 禁止把"大量线程等待同一对象"直接等同于"死锁"——必须证明存在**环形依赖**（A 等 B，B 等 A，或更长闭环）。

### 关键命令
- `!locks` — 查看系统锁（最准确）
- `~* kv` — 查看所有线程调用栈
- `!runaway` — 查看线程运行时间
- `vertarget` — 查看进程信息
- `!handle <handle> f` — 查看句柄类型与持有者（等待链排查）

### 常见原因
- 临界区/互斥量未释放
- 死锁循环（A 等 B，B 等 A）
- 嵌套锁获取顺序不一致
- 线程池饱和

---

## 五、卡死 / 挂起（无崩溃，无死锁闭环）

### 典型特征
- 所有线程都阻塞在正常等待函数（见上）
- 无环形锁依赖
- 但用户感知"卡死"

### 分析流程
1. `~* kv` 全部线程栈，确认没有执行代码的线程
2. 对关键进程（explorer/logonui/dwm）确认主线程栈
3. `dwm.exe` 卡在 `DXGI` / GPU 驱动栈 → 可能 GPU 挂起
4. `winlogon.exe` / `logonui.exe` 卡在 `SAS` 处理或 LogonUI 等待 → 登录链卡死
5. 若某线程在等一个事件/句柄 → `!handle` / `!object <addr>` 找持有者，看持有者是否也在等别的东西

### 结论要求
卡死类结论必须指出**卡住的关键线程 + 它在等什么 + 谁本应响应但没响应**，不能只写"线程都在等待"。

---

## 六、VDI 场景补充关注点

| 进程 / 模块 | 卡死/崩溃时的关注点 |
|---|---|
| `explorer.exe` | 桌面进程；结合会话/display 相关日志看是否被显示驱动或 shell 扩展拖死 |
| `logonui.exe` / `winlogon.exe` | 登录链；卡在此处优先看 GINA/credential provider 及 SSO 组件 |
| `dwm.exe` | 桌面窗口管理器；卡在 DXGI/GPU 栈多为显示驱动或虚拟显卡问题 |
| 虚拟机内 VDI agent 相关进程 | 崩溃栈出现 VDI 自有模块时，记录模块名供上层关联 VDI 日志分析 |