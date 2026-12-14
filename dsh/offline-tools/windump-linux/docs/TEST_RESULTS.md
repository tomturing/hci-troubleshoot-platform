# 验证结果（2026-12-08）

执行环境：macOS Apple Silicon + Docker Engine 29.10.1，容器目标 linux/amd64（仿真）。没有使用 Windows、Wine 或 WinDbg。验证的是 Linux 用户空间实际运行，不是仅生成命令。

## 构建与离线部署

- 固定 Python 3.12.12 bookworm 基础镜像 digest，最终 Docker build 成功。
- 固定 ntoseye 0.53.0、minidump-stackwalk 0.28.1、dump_syms 2.3.9、Volatility 2.28.2，全部实际运行。
- 官方发布资产/wheel 的 URL 和 SHA256：tools.lock.json；构建前校验，安装不访问 pip 网络源。
- 镜像导出为 gzip tar，并实际 docker load 成功：reports/image-load.txt。
- compose.offline.yaml 不含 build，pull_policy=never；实际运行 doctor、两个真实用户态样本和 x86 内核 header-only 示例成功。
- 集成测试使用 --network none，socket 对 1.1.1.1:443 的连接返回网络不可达；保留原始 stderr。不是仅设置一个“离线”环境变量。

## 单元与回归测试

宿主机和最终 Linux 容器 **43/43 通过**。覆盖：x86/AMD64 头部和路由、DumpType 2 summary 路由、ELF guest-memory 路由、显式 online cache 命令、自动 JSON/Markdown 报告、失败 ledger 的解析/引擎记录与 resolved 状态、full-memory flag、非 Windows MDMP 拒绝、未知/截断输入、越界目录、错误机器类型、异常模块计数、真实 dump 中重复 UnusedStream、PE32/PE32+、PDB MSF7 GUID/Age、旧 PDB 拒绝、资源标识不符、下载错误内容拒绝入库、缺失记录、篡改校验、ISF 预置/身份不符、引擎错误/缺失/超时、ntoseye 隔离约束、缺少符号 ledger 的合并计数与 resolved 状态、缓存命中不重复下载，以及 Breakpad Age 大于 9 时的目录大小写。

原始输出：reports/unit-tests.txt、reports/docker-unit-tests.txt。合成头测试不被计为真实 Windows 内核兼容性证明。

## 真实样本与转换

原始完整结果：reports/integration.json；其中 passed=true 表示所有预期断言满足，**包括断言一个已知上游转换失败，并非所有引擎能力均成功**。

| 验证项 | 实际结果 |
|---|---|
| rust-minidump test.dmp | x86、Windows 5.1 build 2600（XP）；2 个线程，崩溃线程 4 帧；analyzed_partial |
| rust-minidump invalid-parameter.dmp | AMD64、Windows 10 build 17134；6 个线程，崩溃线程 3 帧；analyzed_partial |
| dump_syms_regtest64.exe + 对应 PDB | PE timestamp/SizeOfImage、RSDS GUID/Age、PDB info stream 一致，入 SymStore、SHA256 复核成功 |
| dump_syms_regtest64.pdb → Breakpad | 成功，MODULE 标识与源 PDB identity 核对 |
| basic32-min.pdb → Breakpad | 成功，MODULE 标识核对 |
| basic32-min.pdb → ISF | 成功，GUID/Age 核对，写入 windows/PDB/GUID-age.json |
| dump_syms_regtest64.pdb → ISF | **确认失败**：Volatility pdbconv `Unhandled leaf_type: 5636`；报告 known_upstream_gap |
| 用户提供的 `MEMORY.DMP` | 590 MiB、PAGEDU64、DumpType 2；断网本地解析出 169 个内核模块，其中 166 个取得 RSDS PDB identity，3 个没有 CodeView；本地 summary engine 返回 analyzed_partial |
| 用户提供的 `1.dmp` | ELF64 ET_CORE，5 个 PT_LOAD 段；下载并转换精确 `ntkrnlmp.pdb` 后，断网 Volatility `windows.info.Info` 成功，`psscan` 返回 87 个进程，`modscan` 返回 220 个模块；链表型 `pslist/modules` 返回空列表 |
| ntoseye 对无内存的合成 AMD64 内核头 | 非零退出，报告 engine_failed；保留 unknown dump type 0x4 诊断，不当作分析成功 |
| Age=10 标识探测 | 对测试 PDB 的 info/DBI Age 一起修改，dump_syms 输出 Breakpad 后缀 a；identity reader 给 SymStore 后缀 A，分别处理 |

以上两个用户态样本均未采集匹配符号：模块名、地址和线程是真实解析结果，但函数名缺失、帧 trust 含 context/scan 等来源，不能声称精准的完整调用栈。x86 样本来自 XP，**不能替代 Win7 或 Server 2008 的版本验收**。full-memory 路由目前只有合成标志测试。

资源采集测试包括精确 PE/PDB 导入、错误下载内容（模拟）拒绝入库和缺失清单；没有宣称微软历史符号服务器下载成功率，也没有批量下载 Windows 资源。原始测试样本来源、固定 tag 和内容哈希：tests/data/sources.json。

## 尚未验收/明确缺口

- 已有一个真实 Win7 时代 AMD64 DumpType 2 样本完成模块身份提取；Server 2008 非 R2 6001/6002、Win7 7600/7601 的完整内核栈和根因能力仍未完成逐版本验收。
- x86 kernel/small/active/live 等没有可用通用调试引擎路由；仅可提取头部/bugcheck。x86 complete/type5 只是允许尝试 Volatility，不是成功保证。AMD64 DumpType 2 当前只保证本地页映射和模块身份提取。
- AMD64 full/kernel/triage/bitmap/active/live 依赖 ntoseye 的具体解析实现，不能把其文档中的 broad support 扩展为所有 Windows 构建和 dump 变体都可用。
- 已实现 AMD64 DumpType 2 summary 的内核模块枚举和 PE/PDB identity 提取；其它内核 dump 类型仍可能需要对应系统和驱动 PE 文件。未实现完整 x86 PAE/FPO、WOW64 混合上下文验收、内核根因归因、WinDbg 扩展、堆/锁/IRP 等完整调试命令体系。
- PDB 转换不保证所有类型记录或完整 unwind 信息可用；ISF identity 匹配不等于结构齐全。未附生产内核 ISF 或 Windows 系统二进制库。

建议下一阶段首先拿授权的 Server 2008 SP2/Win7 SP1（x86 PAE/非 PAE、AMD64）最小 dump 矩阵，记录采集方式、补丁版本、DumpType、符号覆盖、堆栈参考结果，再扩展格式或引擎；不凭文件后缀或一个合成头宣布全覆盖。
