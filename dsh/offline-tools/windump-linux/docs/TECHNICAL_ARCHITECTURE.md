# WinDump-Linux 技术架构文档

版本：0.1.0（2026-12-08）  
状态：与当前源码、Docker 配置及测试结果一致；后续架构为设计方向，明确标注

## 1. 架构目标与边界

系统在 Linux amd64 Docker 中执行 Windows dump 的离线分诊。它使用标准库读取有限的文件头、PE/PDB 身份信息，使用固定版本上游引擎进行具体分析与转换。解析器按需映射文件，不把多 GB dump 整体载入 Python 内存。一个资源目录承载标准 SymSrv/SymStore 路径、Breakpad `.sym`、Volatility ISF 和采集清单；资源在联网侧按需准备，再整体转移到离线侧。

当前运行接口是 CLI、Python API 与 JSON 文件。没有 HTTP 服务、任务队列、Web UI 或内核调试器自研核心。`ntoseye` 的文本输出保留原文；项目没有通过正则拼凑 WinDbg 式根因结论。

## 2. 组件图

```mermaid
flowchart TB
    subgraph Connected[联网构建机：镜像构建与资源预取]
      Inputs[目标 dump / PE / 本地 PDB] --> Collector[windump collect / convert / seed-isf / verify]
      Collector --> Server[HTTPS 符号服务器：显式 --download]
      Collector --> Resource[(resources: SymStore / Breakpad / ISF / manifests)]
      Vendor[固定版本 vendor 与校验锁] --> Image[Docker 镜像构建]
    end
    Resource --> Transfer[受控文件转移]
    Image --> Transfer
    subgraph Offline[离线 Linux Docker]
      Dump[Windows dump 只读] --> Inspect[格式与身份解析]
      Transfer --> Store[(resources 只读)]
      Inspect --> Router[能力路由]
      Store --> Router
      Router --> Stack[minidump-stackwalk]
      Router --> Ntos[ntoseye]
      Router --> Vol[Volatility windows.info]
      Stack --> Report[JSON + 原始引擎结果 + 缺失/限制]
      Ntos --> Report
      Vol --> Report
    end
```

`compose.yaml` 定义 collector 与 analyzer；在同一台构建机上先 `docker compose build`，再由 collector 按 dump 预取资源。`compose.offline.yaml` 移除构建配置并禁止拉取，适合把镜像和 `resources/` 目录搬到离线机器后运行。analyzer 使用 `network_mode: none`、只读根文件系统、只读 dump/资源主体，仅以单独的可写 bind mount 追加 `resources/manifests/missing-symbols.json`，无 Linux capability、临时 `/tmp`、内存和进程数限制；offline collector 也设置 `network_mode: none`，只允许本地导入和转换。collector 在普通 `compose.yaml` 中允许联网并可写资源目录。镜像默认非 root；compose 可通过 `LOCAL_UID`/`LOCAL_GID` 配合宿主机挂载权限。环境变量 `WINDUMP_NETWORK_ISOLATED=1` 只防止意外直接启动 ntoseye，**真实网络边界由容器网络配置提供**。

资源不写入 Docker 镜像层，而是作为宿主机 `resources/` 持久缓存。collector 每次先按 SymStore 身份路径检查文件，并校验内部 PDB/PE identity；命中缓存时直接复用，多个 dump 共用同一份资源。镜像和 resources 可分别打包、校验和转移。

## 3. 模块职责

| 文件/模块 | 当前职责 | 输出/副作用 |
|---|---|---|
| `windump/formats.py` | 安全边界内读取 MDMP、PAGE/DUMP、PE、MSF7 PDB；校验长度、数量、机器类型 | dump/PE/PDB 元数据或显式错误 |
| `windump/analyzer.py` | 按格式/架构/DumpType 选引擎，调用子进程、限制时长，整理状态 | JSON 报告；保留引擎 stderr/原始数据 |
| `windump/resources.py` | 身份校验、按需下载/导入、SymStore 写入、Breakpad/ISF 转换与单文件预置、SHA256 复核、缺口/失败 ledger 合并与解析 | `resources/` 文件、`missing-symbols.json` 和 `failures.json` |
| `windump/cli.py` | `inspect/analyze/collect/convert/seed-isf/verify/missing-symbols/failures/doctor` 参数与退出码 | stdout JSON；`analyze` 自动写 JSON + Markdown 报告 |
| `tools.lock.json` 与 `vendor/` | 固定上游版本、URL、SHA256 与原始发布包 | 离线镜像构建输入 |
| `tests/` 与 `reports/` | 合成边界测试、真实上游样本、断网集成结果 | 可复核的测试证据 |

## 4. Dump 识别与路由

路由只使用文件头和已解析字段，不依据 `.dmp` 后缀。MDMP 必须有合法版本；SystemInfo 的处理器架构和 Windows platform 决定用户态路由。PAGE/DUMP 与 PAGE/DU64 必须与机器类型 x86/AMD64 一致；`DumpType` 决定 Volatility 或本地 summary parser 是否可尝试。

| 条件 | 0.1.0 路由 | 实际含义 |
|---|---|---|
| Windows MDMP + x86/AMD64 | `minidump-stackwalk --json` | 用户态线程、异常与栈；可能因符号或内存缺失不完整 |
| PAGE/DU64 + AMD64 + DumpType 2 | 本地 summary parser + ntoseye + Volatility 尝试 | 先读取 `_SUMMARY_DUMP64` bitmap、x64 页表和 `PsLoadedModuleList`，再继续跑其它候选引擎；失败写入 failures ledger，不中断成功结果 |
| PAGE/DU64 + AMD64 其它支持类型 | `ntoseye --dump` | 尝试上游内核解析；真实目标版本仍需验证 |
| ELF64 PT_LOAD guest-memory 容器 | `vol-elf` | 识别 ELF load segments，交给 Volatility Elf64Layer；不把 ELF 当作 Windows PAGEDU64 |
| PAGE/DUMP 或 PAGE/DU64 + DumpType 1/5 | 追加 `vol --offline ... windows.info.Info` | Volatility 物理层只对这些类型尝试；info 不等于蓝屏根因 |
| x86 内核其它 DumpType | 无引擎 | 头部/bugcheck；退出码 3（非 header-only 时） |
| 未知/旧非 MDMP/raw | 拒绝 | 提示需要额外导入器，不做猜测 |

自动路由可尝试多个引擎，并逐个记录状态。一个引擎成功不抹除另一个引擎的错误。`--engine` 手动选择必须属于可路由集合。`--header-only` 只返回解析结果，不运行引擎。

关于格式：PAGE/DUMP 32 位与 PAGE/DU64 64 位的字段偏移来自固定版 Volatility header 描述。MDMP 中重复的 `UnusedStream` 槽位被允许；非空重复 stream 会报错。读取时限制 stream/module 数量、字符串和 CodeView 长度，越界与截断会失败。未知或缺失字段不由模块名称推断。

## 5. 资源标识与转换

```mermaid
sequenceDiagram
    participant U as 操作员
    participant C as collector
    participant P as PE/PDB 身份读取器
    participant S as 符号服务器
    participant R as resources
    U->>C: collect --dump 或 --pe [--pdb] [--download]
    C->>P: 读取模块/PE 的 RSDS、时间戳、映像大小
    P-->>C: PDB GUID/Age、PE identity
    alt 本地已有且身份匹配
      C->>R: 校验并复用
    else 显式允许联网下载
      C->>S: HTTPS 按精确文件名和 key 请求
      S-->>C: PDB/PE
      C->>P: 独立检查下载文件的内部 identity
      C->>R: 身份匹配后原子写入 + SHA256 manifest
    else 无资源
      C->>R: 记录 missing 及原因
    end
    C-->>U: collection-latest.json + missing-symbols.json
```

SymStore PDB 路径是 `<name>/<GUID 无横线大写><Age 十六进制大写>/<name>`；PE 路径是 `<name>/<TimeDateStamp 8 位十六进制大写><SizeOfImage 十六进制小写>/<name>`。PDB 身份从 MSF7 info stream 独立读取；PE 身份从 COFF/Optional Header 读取。Breakpad MODULE debug-id 的 Age 十六进制后缀可能为小写，按 dump_syms 实际输出建目录；这个差异有 Age=10 回归测试。

`convert` 用本地 `dump_syms PDB` 生成 `.sym`，校验 MODULE identity 后保存。`--isf` 调用 Volatility `pdbconv -f PDB -o JSON`，校验 metadata 中的 GUID/Age；`seed-isf` 对用户提供的单个 ISF 与本地 PDB 做同样校验后预置。ISF identity 一致仍需确认类型内容齐全。`verify` 重新计算 SymStore、Breakpad、ISF 的 SHA256 并检查相应内部标识。

当前采集器不能从内核 dump 内存自动枚举模块，需由用户提供相同系统/补丁的 `ntoskrnl.exe`、`hal.dll` 和相关驱动 PE。下载只做精确 HTTPS 请求，每文件上限 512 MiB；不解析压缩 `.pd_`、CAB、`file.ptr`，也不扫描历史版本库。采集结果中逐项记录 missing/error，避免静默回退到错误符号。

### 缺少符号的持久记录

`record_missing_symbols()` 被 `analyze()` 和 `collect()` 共同调用，只接收缺少 PDB/Breakpad 的条目。它以 `kind|name|key` 作为稳定 ID，原子写入 `manifests/missing-symbols.json`：

```json
{
  "id": "pdb|ntdll.pdb|GUIDAGE",
  "kind": "pdb",
  "name": "ntdll.pdb",
  "key": "GUIDAGE",
  "status": "missing",
  "first_seen": "2026-12-08T08:00:00Z",
  "last_seen": "2026-12-08T08:20:00Z",
  "occurrences": 2,
  "last_reason": "not local; use --download ...",
  "dump_refs": [{"dump_path": "/dumps/a.dmp", "architecture": "amd64"}]
}
```

每次写入和 `missing-symbols --status ...` 查询都会检查本地资源：PDB 检查 SymStore 文件，Breakpad 按大小写不敏感的 debug-id 目录检查 `.sym` 文件。资源存在时只改变状态并增加 `resolved_at`，不删除历史观察。分析报告包含 `missing_symbols_ledger` 和 `missing_symbol_ids`，所以自动化系统可把报告直接关联到后续资源补齐任务。ledger 损坏会作为格式错误返回，避免静默丢失历史。

## 6. 分析执行与 JSON 合同

引擎固定版本：ntoseye 0.53.0、minidump-stackwalk 0.28.1、dump_syms 2.3.9、Volatility 3 2.28.2。`vol --version` 在该版不存在，`doctor` 通过 Python 包元数据读取 Volatility 版本。具体官方参数和源码链接见 [上游核实](UPSTREAM.md)。

`analyze()` 默认使用 `network_mode=offline`，建立临时 HOME/XDG cache，逐引擎执行并默认设置 180 秒超时。`network_mode=cache` 时，minidump-stackwalk 使用微软 symbol URL 和持久 cache，ntoseye 使用持久 HOME/SymStore，Volatility 使用 `-u`、持久 cache 和本地 ISF；网络只在 cache 模式启用。子进程失败、超时或不可用有独立状态，不吞掉 stderr。

JSON 合同见 [report.schema.json](report.schema.json)。顶层包含 `schema_version=1`、`status`、`dump`、`route`、`engines`、`missing_resources`、`missing_symbols_ledger`、`missing_symbol_ids`、`failures_ledger`、`failure_ids`、`report_files`、`analysis_limitations`，以及常见 OS/架构/异常/模块/线程/栈字段。对 rust-minidump，保留其原生线程和帧字段，包括 `trust` 与 `missing_symbols`；对 ntoseye，保留原始文本；对 Volatility，保留原生 JSON。`suspected_driver` 固定为 `null`，不根据栈顶自动猜根因。每次分析无论成功、部分成功或失败，都由 reporting 模块写 JSON 和 Markdown 两份结果。

失败 ledger 以 `stage + operation + subject` 生成稳定 ID，记录 `open/resolved`、原因、退出码/命令、时间和次数。解析失败在抛出原始错误前落盘；引擎失败/超时/无网络/JSON 无效、资源下载或 identity 错配也落盘。成功重试按同一 subject 关闭对应失败，历史观察保留，避免只看到最后一次成功而丢失中间失败。

退出码：0 为命令完成，2 为输入/解析/转换错误，3 为无路由或分析引擎失败，4 为采集资源缺失/校验失败。`analyzed_partial` 表示至少一个引擎返回 0，仍须人工判断信息完整性。`collection-latest.json` 是最近一次采集结果，当前没有案件级数据库或历史版本管理。

## 7. 部署、构建与运维

联网构建：`dsh/offline-tools/windump-linux/scripts/fetch_tools.py` 按 `tools.lock.json` 取固定包并校验 SHA256。Dockerfile 使用固定 digest 的 Python 3.12.12 slim bookworm 基础镜像，安装 vendor wheel 并从官方 tar 提取可执行文件；构建不调用不受控的远程 installer。生成的镜像可用 `docker save` 搬入隔离环境，并通过 `docker load` 恢复。离线运行必须使用 `compose.offline.yaml`，其 `pull_policy: never` 且无 build 配置。

运行目录：

```text
/dumps       输入 dump，只读
/resources   分析侧符号资源只读，manifests 子目录追加 ledger；采集侧可写
/reports     JSON 与运行记录，可写
/inputs      采集侧本地 PE/PDB/ISF，只读
/tmp         每次分析的临时 HOME、缓存、转换中间文件
```

建议归档每次报告、dump SHA256、资源仓快照或其 manifest、镜像 digest、采集日志和审阅结论。现有 CLI 输出会包含本地路径与上游原始诊断，分享报告前按组织要求检查敏感内容。大 dump 的总运行时间和存储量取决于引擎、资源和 `/tmp` 配额；当前 4 GiB 内存限制、2 GiB tmpfs 是 MVP 默认值，生产环境需用目标样本测量后调整。

## 8. 验证证据与已知技术缺口

最终镜像在 macOS Apple Silicon 上以 linux/amd64 仿真构建并运行。宿主机及容器各 34 项测试通过；真实上游 x86 Windows XP 与 AMD64 Windows 10 用户态样本在 `--network none` 下得到线程与栈；镜像导出及重新加载成功。测试数据并非 Server 2008/Win7 内核样本，不能替代其验收。详见 [测试报告](TEST_RESULTS.md) 和 `reports/`。

已确认的缺口：

- ntoseye 不支持 x86；Volatility crash 层仅接受 DumpType 1/5。x86 kernel/small/active/live 多数格式无可用内核调试路由。
- Server 2008 非 R2、Win7、WOW64、真实 full 用户态与真实内核 dump 均缺目标样本验收。
- 没有内核模块自动枚举、x86 PAE/FPO 调试器、真实内核栈精度或自动根因归因。
- Volatility `pdbconv` 对一个真实测试 PDB 返回 `Unhandled leaf_type: 5636`，说明 ISF 转换并非全覆盖。
- PE 时间戳/大小和 PDB GUID/Age 是查找及版本标识，不证明文件来源可信；资源来源需要部署方控制。

下一步的技术决策必须由真实样本矩阵驱动：先记录失败落在格式、页表、符号、类型转换还是栈展开，再决定补解析器、切换引擎或维持明确不支持。不能仅增加 `route()` 分支就宣称兼容。
