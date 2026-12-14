# 蓝屏（BugCheck）模式分析经验

> 本文档由 `vdi-windump-analyzer` 在**判定为蓝屏 dump（有 BugCheck 码）时动态检索**，不要预读或全量加载。命令统一为 `windbg-mcp` 调用形式。

---

## 零、最高原则：蓝屏点不能靠 `!analyze -v` 定位

`!analyze -v` 报出的 `STACK_TEXT` / `Probably caused by` **大概率不是真正的蓝屏点**。原因：BugCheck 发生时触发线程给各 CPU 发冻结 IPI，各 CPU 陆续进入 `KeBugCheckEx` → `KiBugCheckDispatch`；`!analyze` 常把**最后进入 bugcheck 流程的 CPU/线程**当成故障点，那是"收尾者"不是"肇事者"。

**正确做法**：
1. `!analyze -v` **只取** `BugCheck` 码、4 个参数、`Probably caused by` 里的驱动名作为**线索**（不当结论）、`DumpType`。
2. 用 `~* kv` 或 `!process 0 7` **逐个线程看完整内核栈**，找栈顶不是 `KiSwapContext` / `KeWaitForSingleObject` / `IdleLoop` / `KeBugCheckEx` 系列的线程——真正在执行代码的才是嫌疑人。
3. `!analyze -v` 的 `STACK_TEXT` 里若是 `nt!KeBugCheckEx` / `nt!KiBugCheckDispatch` / `hal!HalpDma...`，**直接判定为收尾栈，忽略**。

> 本原则与主 SOP「蓝屏 dump 的定位原则」一致，此处为知识库视角的展开。

---

## 一、BugCheck 速查表

> 每条给出「名称 / 关键参数 / 推理方向 / 首选命令」。参数含义以 `!analyze -v` 输出的 `Arg1~Arg4` 为准。

### 常见内核异常类

| BugCheck | 名称 | 关键参数 | 推理方向 | 首选命令 |
|---|---|---|---|---|
| 0x8E | KERNEL_MODE_EXCEPTION_NOT_HANDLED | P1=异常类型, P2=崩溃地址 | 崩溃地址指向驱动，定位驱动名 | `k; !err 8E; .trap; u @$ip` |
| 0x1E | KMODE_EXCEPTION_NOT_HANDLED | P1=异常代码 | 类似 0x8E | `k; !err 1E` |
| 0x7E | SYSTEM_THREAD_EXCEPTION_NOT_HANDLED | P1=异常类型 | 系统线程内未处理异常，栈找肇事线程 | `k; !err 7E` |
| 0x3B | SYSTEM_SERVICE_EXCEPTION | — | 内核态代码执行异常 | `k; !err 3B` |
| 0xC2 | BAD_POOL_CALLER | P1=操作类型, P2~P4=池地址等 | 池操作非法（重复释放/错误池类型） | `k; !err C2; !pool <addr>` |
| 0x19 | BAD_POOL_HEADER | P1~P4 | 池头损坏 | `k; !err 19; !pool <addr>` |
| 0x50 | PAGE_FAULT_IN_NONPAGED_AREA | P1=访问地址, P4=指令地址 | 访问不存在的非分页内存 | `k; !err 50; !pool <P1>` |
| 0xD1 | DRIVER_IRQL_NOT_LESS_OR_EQUAL | P1=访问地址, P3=IRQL, P4=指令地址 | 驱动在高端 IRQL 访问了分页内存 | `k; !err D1; r cr0; r cr3` |
| 0xA | IRQL_NOT_LESS_OR_EQUAL | P1=访问地址, P3=IRQL | 内核在 IRQL 过高时访问内存 | `k; !err A` |
| 0xBE | ATTEMPTED_WRITE_TO_READONLY_MEMORY | P1=目标地址 | 写只读内存（多为驱动越界写代码段） | `k; !err BE` |
| 0x7F | UNEXPECTED_KERNEL_MODE_TRAP | P1=陷阱号 | 双重故障/栈溢出/内核漏洞 | `k; !err 7F; .trap` |
| 0x2E | DATA_BUS_ERROR | P1=错误地址 | 硬件错误或内存寻址问题 | `k; !err 2E; !pool <addr>` |
| 0x139 | KERNEL_SECURITY_CHECK_FAILURE | P1=检查类型 | 栈/池损坏或安全检查失败 | `k; !err 139; !pool; !chkimg` |
| 0xEF | CRITICAL_PROCESS_DIED | P1=进程 | 关键进程终止（常需用户态 dump 配合） | `k; !err EF; !process -1 0` |
| 0x9F | DRIVER_POWER_STATE_FAILURE | P3=设备对象 | 驱动电源状态失败，未完成 IRP | `k; !err 9F; !devstack; !irp` |
| 0x0A | IRQL_NOT_LESS_OR_EQUAL | 同 0xA | 见 0xA | `k; !err A` |

### VDI / 存储 / 引导类（vdi 现场高频）

| BugCheck | 名称 | 关键参数 | 推理方向 | 首选命令 |
|---|---|---|---|---|
| 0x7B | INACCESSIBLE_BOOT_DEVICE | — | 多为存储驱动（vioscsi/storport/disk）或引导期驱动问题 | `k; !err 7B; lm; !devobj` |
| 0x7A | KERNEL_DATA_INPAGE_ERROR | P1=状态, P2~P4=地址 | 磁盘/存储读取失败 | `k; !err 7A` |
| 0x24 | NTFS_FILE_SYSTEM | P1=崩溃状态 | NTFS 驱动内部错误 | `k; !err 24; !fileinfo` |
| 0xFE | BUGCODE_USB_DRIVER | P3=USB 设备地址 | USB 驱动栈故障（USB 映射场景关注） | `k; !err FE; !usbtree` |
| 0xCB | DRIVER_LEFT_LOCKED_PAGES_IN_PROCESS | P1=驱动名称 | 驱动锁页后未解锁 | `k; !err CB; !process -1 0` |
| 0xC4 | DRIVER_VERIFIER_DETECTION_VIOLATION | P1=违规类型 | 驱动验证器捕获的违规（常为驱动 bug） | `k; !err C4` |
| 0xD6 | DRIVER_PAGE_FAULT_IN_FREED_SPECIAL_POOL | — | 驱动访问已释放的特殊池 | `k; !err D6` |

---

## 二、按 BugCheck 码的专项分析

### 0xD1 / 0x50 / 0x7E（非法内存访问类）
- 栈里找**正在访问非法地址的驱动帧**
- 0xD1 看 P3（IRQL）与 P4（指令地址）反查模块：`ln <P4>` 定位指令所在模块+偏移
- 结合 `!pool <P1>` 确认访问地址是否已释放/非池

### 0x7B / 0x7A（存储/引导类）
- 多为存储驱动栈（`vioscsi` / `storport` / `disk` / `ntfs`）
- 看引导阶段线程栈（`!process 0 7` 里引导相关进程）
- `lm` 确认存储驱动版本

### 0x9F（电源状态失败）
- 查 powers 状态机与未完成 IRP
- `!devstack <devobj>` 顺着挂起 IRP 找责任驱动
- `!irp` 看未完成 IRP 的发起方

### 0x139 / 0xC2 / 0x19（安全/池损坏类）
- 看是否栈损坏 / 池损坏
- `!pool` 检查可疑池块头
- `!chkimg` 检查代码段是否被改写

### 0xEF（关键进程终止）
- 栈外还要看是**哪个关键进程**崩了
- 常需配合该进程的用户态 dump 才能定位真正的崩溃原因

---

## 三、结论判定标准（硬要求）

`root_cause` 必须能指向：
- 一个**具体的肇事线程栈帧**（模块 + 函数），或
- 一个**明确的 BugCheck 语义**（如池损坏、断言失败）

**不能只写**「`!analyze` 提示 xxx.sys」——那是线索不是结论。必须用逐线程看栈证明该驱动/模块确实在执行非法操作，且其 IRQL / 操作与 BugCheck 语义吻合。

---

## 四、蓝屏修复方向通用规律

蓝屏根因几乎总是**某个驱动**的问题（少数为硬件/内存）。定位方法：在肇事线程栈里找**最后加载的非微软驱动**（第三方驱动 / VDI 自有驱动 `.sys`），该驱动为最大嫌疑对象，据此给出修复方向（更新驱动 / 回退版本 / 联系厂商），而非精确源码行号——蓝屏场景驱动 PDB 通常不完整。

---

## 五、VDI 已知蓝屏场景与 dump 未生成

### 5.1 已知场景（先按时间线比对，命中即走预警/固定处置）

| 场景 | 判据 | 处置 |
|---|---|---|
| 0x7B 启动蓝屏 | BugCheck 0x7B，启动阶段无法访问系统分区 | 按 `vdi-vdesk-boot-repair` 候选查 viostor service/ConfigFlags/StartOverride/fastIO |
| 更新模板 / 升级 545 后蓝屏 | 蓝屏时间与模板更新、升级动作吻合 | 回退模板/版本，按对应预警处理 |
| 软件分发导致蓝屏 | 时间与分发任务吻合 | 对照预警 **YJ20190614001 / YJ20200611002**，核对分发内容与时间 |
| 5.4.1 还原模式部署概率性开机蓝屏 | 版本 5.4.1 + 还原模式部署 | 对照预警 **YJ20200318001** |
| UPM / `sfvdi_minifilter.sys` 蓝屏 | 代码 **0xA / IRQL_NOT_LESS_OR_EQUAL**，栈中出现 `sfvdi_minifilter`（桌面云限制 U 盘读写的驱动） | 对照预警 **YJ20211104002** |
| 嵌套虚拟化 | 集群内多台同时蓝屏，环境中运行了虚拟化软件 | 桌面云**不支持嵌套虚拟化**，移除该软件后观察 |
| 宿主硬件故障 | 蓝屏集中在同一台宿主上的虚拟机 | 迁移虚拟机并检修/更换宿主硬件【高危】 |

> 批量/特定操作触发时，**不要只盯单个 dump**：先确认版本、模板、分发、还原模式、宿主归属，再决定是否需要逐台分析。

### 5.2 蓝屏后未生成 / 取不出 dump 的检查清单

1. **目录被改**：默认 `C:\Windows\MEMORY.DMP` 与 `C:\Windows\Minidump\xxxxx.dmp`，确认注册表 dump 路径未被修改。
2. **虚拟内存**：被禁用或小于 dump 需求（正常需 >1G 且足以容纳 dump）。
3. **磁盘空间**：保存 dump 的分区剩余空间不足。
4. **VMP 选项**：虚拟机「异常重启」与 fastIO 磁盘未关闭——两者都可能让 dump 写一半被重启或写不进磁盘，先关闭再复现【高危】。
5. **viostor `IDESNCompat`**：VDI 5.0 起若 `HKLM\SYSTEM\CurrentControlSet\services\viostor\Parameters\IDESNCompat` 存在，值改为 **0**。
6. **取不出 dump**：先试带网络的安全模式 / 「最后一次正确配置」开机取出；仍不行则新增一块磁盘、取消 fastIO 后用 PE 启动，把 dump 复制到新盘，再将新盘挂给可正常开机的虚拟机 B 取出。

> dump 缺失时先按 1-5 补采，**不要在没有 dump 的情况下强行给出蓝屏根因**。