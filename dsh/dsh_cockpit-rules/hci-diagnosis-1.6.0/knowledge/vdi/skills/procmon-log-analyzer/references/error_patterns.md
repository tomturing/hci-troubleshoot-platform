# Process Monitor 事件错误码参考

## 文件系统操作结果码

### 成功状态
| 结果码 | 含义 |
|--------|------|
| SUCCESS | 操作成功完成 |
| 0x0 / NOERROR | 无错误 |
| BUFFER OVERFLOW | 缓冲区溢出（部分成功） |
| NO MORE FILES | 枚举完成（正常） |
| END OF FILE | 到达文件末尾（正常） |
| REPARSE | 重解析点已处理 |

### 路径/文件缺失类
| 结果码 | 含义 | 常见原因 |
|--------|------|----------|
| NAME NOT FOUND | 文件名/路径不存在 | DLL缺失、配置文件缺失、COM组件未注册 |
| PATH NOT FOUND | 路径不存在 | 依赖目录被删除、网络路径不可达 |
| NOT FOUND | 对象未找到 | 注册表键缺失、服务未安装 |
| NO SUCH FILE | 文件不存在 | 同 NAME NOT FOUND |
| OBJECT NAME NOT FOUND | 内核对象名找不到 | 同步对象、Section 对象缺失 |

### 权限/访问类
| 结果码 | 含义 | 常见原因 |
|--------|------|----------|
| ACCESS DENIED | 访问被拒绝 | 权限不足、文件被占用、杀软拦截 |
| PRIVILEGE NOT HELD | 缺少所需特权 | 需要管理员权限的操作 |
| SHARING VIOLATION | 共享冲突 | 文件被其他进程独占打开 |
| FILE LOCKED | 文件已锁定 | 文件锁定冲突 |

### 资源/内存类
| 结果码 | 含义 | 常见原因 |
|--------|------|----------|
| INSUFFICIENT RESOURCES | 系统资源不足 | 内存耗尽、句柄表满 |
| TOO MANY OPENED FILES | 打开文件数过多 | 句柄泄漏 |
| OUT OF MEMORY | 内存不足 | 内存泄漏或系统配置过低 |
| QUOTA EXCEEDED | 配额超出 | 进程配额限制 |

### 通信/网络类
| 结果码 | 含义 | 常见原因 |
|--------|------|----------|
| PIPE BROKEN | 管道已断开 | 对端进程退出 |
| RPC SERVER UNAVAILABLE | RPC服务不可用 | COM服务未启动 |
| BAD NETWORK PATH | 网络路径不可达 | 网络断开、DNS解析失败 |
| CONNECTION REFUSED | 连接被拒绝 | 目标端口未监听 |

### 异常终止类
| 结果码 | 含义 | 常见原因 |
|--------|------|----------|
| CANCELLED | 操作已取消 | 用户取消或超时 |
| FAST IO DISALLOWED | 快速IO不允许 | 文件系统不支持 |
| INVALID PARAMETER | 参数无效 | API调用参数错误 |
| INVALID HANDLE | 句柄无效 | 双重关闭或UAF |

---

## 注册表操作异常模式

### 常见故障指示
| 现象 | 可能原因 |
|------|----------|
| 大量 RegOpenKey + NAME NOT FOUND | COM组件未注册、应用程序配置损坏 |
| RegQueryValue + ACCESS DENIED | 权限不足、注册表虚拟化问题 |
| RegCreateKey + ACCESS DENIED | 需要管理员权限写入 HKLM |
| 重复 RegOpenKey/RegCloseKey | 低效的注册表访问模式（性能问题） |

---

## 进程/线程操作异常模式

| 现象 | 可能原因 |
|------|----------|
| Process Start 后立即 Process Exit (ExitStatus=非0) | 启动即崩溃 |
| Thread Create 但无对应 Thread Exit | 线程泄漏或死锁 |
| Load Image + NAME NOT FOUND | DLL缺失 |
| Load Image 来自临时目录 | 恶意DLL侧加载 |
| 异常多的 Thread Create/Exit | 线程风暴（性能问题） |

---

## 崩溃快速定位规则

1. **NAME NOT FOUND + .dll** → 查看是否有依赖缺失
2. **ACCESS DENIED + 大量重试** → 杀软拦截或权限问题
3. **Process Exit + 非零退出码** → 程序崩溃
4. **Load Image + 非标准路径 DLL** → 注入/劫持
5. **重复的 NAME NOT FOUND 在同一路径** → 功能/性能影响
6. **BUFFER OVERFLOW + 注册表查询** → 缓冲区太小，可能需要重试
