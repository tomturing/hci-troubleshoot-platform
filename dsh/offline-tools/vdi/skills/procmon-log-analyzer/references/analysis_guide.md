# Process Monitor 行为分析参考指南

## 1. Windows 进程正常启动序列

一个正常的 Windows 进程启动后，ProcMon 应该观察到以下事件序列：

```
Phase 1: 进程创建
├── Process Start (由父进程触发)
└── Thread Create (主线程)

Phase 2: 系统 DLL 加载 (按依赖顺序)
├── Load Image: ntdll.dll      ← 必然第一个加载
├── Load Image: kernel32.dll   ← 或 kernelbase.dll
├── Load Image: user32.dll     ← GUI 程序
├── Load Image: gdi32.dll      ← GUI 程序
├── Load Image: advapi32.dll
├── Load Image: ole32.dll      ← COM 程序
└── ... 其他系统 DLL

Phase 3: 应用程序 DLL 加载
├── Load Image: <应用自有 DLL>
├── Load Image: <第三方依赖 DLL>
└── Load Image: <插件 DLL>

Phase 4: 初始化操作
├── 配置文件读取 (CreateFile/ReadFile)
├── 注册表查询 (RegOpenKey/RegQueryValue)
├── 网络连接 (TCP Connect) — 如有
├── COM 初始化 (RegOpenKey CLSID 路径)
└── 窗口创建 (CreateFile \Window\...)

Phase 5: 正常运行
├── 周期性文件操作
├── 周期性注册表操作
└── 用户交互响应

Phase 6: 退出
├── Unload Image × N (DLL 卸载)
├── Thread Exit × N
└── Process Exit (ExitStatus)
```

## 2. 异常模式速查

### 2.1 启动失败模式

| 模式 | 特征事件 | 退出码 | 根因 |
|------|----------|--------|------|
| DLL 缺失 | Load Image → NAME NOT FOUND × N | 0xC0000135 (STATUS_DLL_NOT_FOUND) | 依赖 DLL 未安装 |
| 入口点异常 | Process Start → Process Exit (< 1秒) | 0xC0000142 (STATUS_DLL_INIT_FAILED) | DLL Main 函数返回失败 |
| 内存不足 | Process Start → Process Exit | 0xC0000017 (STATUS_NO_MEMORY) | 系统内存不足 |
| 参数错误 | Process Start → Process Exit | 0xC000014B (STATUS_INVALID_PARAMETER) | 命令行参数无效 |
| 权限不足 | Process Start → ACCESS DENIED | 0xC0000022 (STATUS_ACCESS_DENIED) | 需要管理员权限 |

### 2.2 运行崩溃模式

| 模式 | 退出码 | 典型前兆事件 |
|------|--------|-------------|
| 空指针访问 | 0xC0000005 (ACCESS_VIOLATION) | 注册表/文件读取失败后继续操作 |
| 栈溢出 | 0xC00000FD (STACK_OVERFLOW) | 深层递归调用 |
| 堆损坏 | 0xC0000374 (HEAP_CORRUPTION) | 大量内存分配/释放 |
| 非法指令 | 0xC000001D (ILLEGAL_INSTRUCTION) | 代码段被覆盖 |
| C++ 异常 | 0xE06D7363 (C++ EH) | 特定操作失败后抛出 |

### 2.3 卡慢模式

| 模式 | ProcMon 特征 | 用户体验 |
|------|-------------|----------|
| 文件搜索风暴 | 同一文件名在多个目录出现 NAME NOT FOUND | 启动慢、打开文件对话框卡住 |
| 注册表扫描 | 短时间内 > 500 次 RegOpenKey/RegQueryValue | 启动慢、设置页面卡住 |
| 网络超时重试 | TCP Connect → TIMEOUT → 重试 × N | 联网功能卡住 |
| 锁等待 | SHARING VIOLATION 重复出现 | 文件保存失败或缓慢 |
| 句柄泄漏 | CreateFile 远多于 CloseFile | 运行越久越慢，最终崩溃 |
| COM 创建慢 | CLSID 路径 RegQueryValue 后长时间才创建 | 功能调出慢 |

### 2.4 安装失败模式

| 模式 | 关键事件 | 解决方案 |
|------|----------|----------|
| 写入权限 | CreateFile + ACCESS DENIED (目标目录) | 以管理员运行安装程序 |
| 注册表权限 | RegCreateKey + ACCESS DENIED (HKLM) | 需要管理员权限 |
| 磁盘空间 | WriteFile + DISK FULL | 清理磁盘空间 |
| 文件占用 | CreateFile + SHARING VIOLATION | 关闭占用进程或重启 |
| 临时目录不可写 | TEMP 目录路径 + ACCESS DENIED | 检查 %TEMP% 环境变量 |

## 3. DLL 加载路径搜索顺序

理解 Windows DLL 搜索顺序对于判断 NAME NOT FOUND 是否正常至关重要：

```
对于已知 DLL (Known DLLs):
  1. Known DLLs 注册表列表 → 直接映射到 System32

对于未知 DLL（标准搜索顺序）：
  1. 应用程序所在目录
  2. System32 目录 (C:\Windows\System32)
  3. System 目录 (C:\Windows\System)
  4. Windows 目录 (C:\Windows)
  5. 当前工作目录
  6. PATH 环境变量列出的目录

对于 SafeDllSearchMode 启用时（默认，除 XP）：
  步骤 5 (当前工作目录) 移到步骤 2 和 3 之间
```

**这意味着**：看到 NAME NOT FOUND 在多个目录中出现在同一 DLL 上，通常是正常的搜索探测。

## 4. 典型的第三方干扰/注入检测点

### 4.1 检测窗口钩子 (SetWindowsHookEx)

ProcMon 中表现为：
- 加载 `*.dll` 路径来自非系统目录
- 注册表路径含 `\Software\Microsoft\Windows\CurrentVersion\Shell Extensions\`
- 目标进程中突然加载了看起来与主应用无关的 DLL

### 4.2 检测 AppInit_DLLs 注入

ProcMon 中表现为：
- 注册表读取 `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Windows\AppInit_DLLs`
- 所有 GUI 进程在启动时加载该 DLL

### 4.3 检测 COM 劫持

ProcMon 中表现为：
- RegOpenKey CLSID 路径 + NAME NOT FOUND → 然后 ACCESS DENIED → 加载了其他目录的 DLL
- 进程加载的 DLL 路径与原注册的 InprocServer32 不一致

### 4.4 检测映像劫持 (Image File Execution Options)

ProcMon 中表现为：
- 注册表查询 `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\<进程名>`
- 有 Debugger 值 → 启动的是替代程序而非原程序

## 5. ProcMon 操作类别速查

### 文件系统操作 (File System)
| 操作名 | 含义 |
|--------|------|
| CreateFile | 打开/创建文件或设备 |
| ReadFile | 读取文件数据 |
| WriteFile | 写入文件数据 |
| CloseFile | 关闭文件句柄 |
| QueryDirectory | 枚举目录内容 |
| QueryBasicInformationFile | 获取文件基本属性 |
| QueryStandardInformationFile | 获取文件标准信息 |
| SetEndOfFileInformationFile | 截断/扩展文件 |
| SetDispositionInformationFile | 标记文件删除 |
| DeleteFile | 删除文件 |
| FileSystemControl | 文件系统控制操作 |

### 注册表操作 (Registry)
| 操作名 | 含义 |
|--------|------|
| RegOpenKey | 打开注册表键 |
| RegCreateKey | 创建/打开注册表键 |
| RegCloseKey | 关闭注册表键 |
| RegQueryValue | 查询值数据 |
| RegSetValue | 设置值数据 |
| RegDeleteValue | 删除值 |
| RegDeleteKey | 删除键 |
| RegEnumKey | 枚举子键 |
| RegEnumValue | 枚举值 |
| RegQueryKeySecurity | 查询键安全描述符 |

### 进程/线程操作 (Process/Thread)
| 操作名 | 含义 |
|--------|------|
| Process Start | 进程开始运行 |
| Process Exit | 进程退出 (含退出码) |
| Thread Create | 创建线程 |
| Thread Exit | 线程退出 |
| Load Image | 加载可执行映像 (DLL/EXE) |
| Unload Image | 卸载可执行映像 |
| CreateFileMapping | 创建文件映射 (Section) |

## 6. 常见退出码速查

| 退出码 | 含义 | 常见原因 |
|--------|------|----------|
| 0x0 | STATUS_SUCCESS | 正常退出 |
| 0xC0000005 | STATUS_ACCESS_VIOLATION | 内存访问违规 |
| 0xC0000135 | STATUS_DLL_NOT_FOUND | DLL 缺失 |
| 0xC0000142 | STATUS_DLL_INIT_FAILED | DLL 初始化失败 |
| 0xC00000FD | STATUS_STACK_OVERFLOW | 栈溢出 |
| 0xC0000374 | STATUS_HEAP_CORRUPTION | 堆损坏 |
| 0xC0000409 | STATUS_STACK_BUFFER_OVERRUN | 栈缓冲区溢出 |
| 0xE06D7363 | C++ Exception | 未捕获的 C++ 异常 |
| 0x40010004 | DBG_PRINTEXCEPTION_C | OutputDebugString |
| 0x80000003 | STATUS_BREAKPOINT | 断言或断点 |
