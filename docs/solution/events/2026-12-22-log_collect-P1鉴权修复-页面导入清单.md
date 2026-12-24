# log_collect P1 直传鉴权与打包稳定性修复 —— 管理页面导入清单

> 工单：`Q2026121600687`、`Q2026122101095`
> 用途：在「工具管理 → acli 插件」页面手工导入/更新 `log_collect` 插件规格（测试环境手工导入、生产环境同法导入）。
> 配套修复说明：`docs/solution/events/2026-12-17-acli-log_collect直传认证头修复说明.md`（已在 main）。
> 生成来源：`scripts/gen_log_collect_p1_auth_spec.py`（spec 由平台 domain 层编译，spec_hash 与服务端逐字节一致）。
> 当前版本：`1.0.2`（1.0.1 仅含 P1 鉴权与容器自检修复，已被本版取代）。

> **正确操作速览**
>
> - 列表已有 `log_collect`（如当前测试环境为 `1.0.1` / 已发布 `r1`）：点该行右侧 **「编辑」**，按本清单修改并保存（**不要点「新建插件」**）。
> - 列表没有 `log_collect`（首次导入 / 全新环境）：点 **「新建插件」**，更新模式必须选 **「覆盖内置插件」**，再逐项填写。
> - 操作顺序：① 页面重新下载新版 `terminal_bridge.exe` 并替换常驻 → ② 导入/编辑保存 v1.0.2 规格 → ③ 客户侧触发 `acli_sync` 收敛。

## 导入方式：覆盖内置插件（`builtin_override`）

`log_collect` 是 HCI 出厂 7 个内置插件之一（`BUILTIN_PLUGINS` 含 `log_collect`）。平台校验禁止用 `third_party` 新增与内置插件重名（会报“新增插件不得与出厂内置插件重名”），因此 `update_mode` 必须为 **「覆盖内置插件」（builtin_override）**。

页面「编辑」与「新建插件」最终都调用同一个保存接口 `POST /api/v1/acli-plugins/specs`：后端按 `plugin_name` upsert 插件档案（`acli_plugin` 主键为 `plugin_name`，不会产生两条同名插件记录），并在 `acli_plugin_spec` 追加一个不可变 revision（`r1` → `r2`）。两个入口的差异只在表单初始值：

| 环境现状 | 推荐入口 | 行为 |
|---|---|---|
| 列表已有 `log_collect` 行（如本测试环境已有 `1.0.1` / `r1`） | 点该行 **「编辑」** | 表单用现有规格完整回填（含 `plugin_uuid`、`builtin_override`、旧脚本），只需改版本、变更说明与附加文件；保存后追加 `r2` |
| 列表没有 `log_collect` 行 | 点 **「新建插件」** | 表单为空白模板，需要按下方字段表逐项填写；保存后创建 `r1` |

> 不要在有现成 `log_collect` 行时点「新建插件」重录：功能上虽等价（会 upsert 到同一插件并生成新 revision），但「新建」会清空插件名、`plugin_uuid`、脚本内容、`smoke_args`、`change_log` 与附加文件等字段，须全部重填，漏填会被校验拒绝，操作风险更高。「编辑」会自动回填 r1 规格，更稳妥。

该模式语义：设备侧收敛时先 `cp -a` 保留出厂完整目录，只覆盖本清单声明的 3 个文件（入口 `plugin` + 两个脚本），其余出厂资产原样保留，冒烟失败自动回滚。

> **桥版本前提**：覆盖 `plugin` 入口且保留出厂 `manifest.container` 运行属性，依赖桥侧 `builtin_override` 两项能力（`terminal_bridge/internal/acli/acli_plugin_deploy.go`：显式声明时写入 `plugin`、不写入平台编译的 `manifest.json`）。请使用 `v2.40.0-26-ge3af21c2`（2026-12-23 合入）及以后的 bridge exe；更早的构建存在两类问题：`v2.40.0-17-ge5dae9f9` / `v2.40.0-20-g709e68a0` 会跳过 `plugin` 写入，导致 `plugin` 摘要永远不匹配、每轮同步反复覆盖却无法收敛；`v2.40.0-22-geb19fdca` / `v2.40.0-25-gf2c11c5b` 会整份覆盖平台 `manifest.json`（`container` 为空），抹掉容器型插件运行属性，使 `acli log_collect` 无法转发进容器。请先从页面重新下载 `terminal_bridge.exe`，并确认分发目录 `bridge-version.json` 中的 `version` 不低于 `v2.40.0-26-ge3af21c2`。

## 页面字段与操作步骤

### 方式 A：编辑已有的 `log_collect` 行（当前测试环境推荐）

1. 在「工具管理 → acli 插件」列表找到 `log_collect`（版本 `1.0.1`、类型 `内置覆盖`、已发布 `r1`），点该行右侧 **「编辑」**。
2. 表单已回填 r1 规格；按下方「字段填写值」确认/修改字段，未提到的字段保持原值，不要清空。
3. 附加文件区（r1 原有两行 `remote_transfer.py`、`sfd_main.py`）：逐行把 `content` 替换为 v1.0.2 修复全文；再点一次「+ 添加附加文件」新增 `plugin` 行（mode `0755`）。最终应恰好 3 行。
4. 点击「保存规格」，在二次确认弹窗中确认「覆盖内置插件」。

### 方式 B：新建 `log_collect`（仅当列表没有该行时）

点「新建插件」→ 按下文「字段填写值」在基本信息 / 脚本与文件 / 参数与选项三个页签逐项填写；更新模式必须选 **「覆盖内置插件」**。

### 字段填写值（方式 A 与方式 B 共用）

基本信息页：

| 字段 | 填写值 |
|---|---|
| 更新模式 | **覆盖内置插件**（builtin_override） |
| 插件名 | `log_collect`（编辑态该字段禁用，不可改） |
| 现场注册项原 id（plugin_uuid） | 新建时必填；编辑时已回填则保留原值即可。值从目标节点 `/sf/data/local/acli/plugins/log_collect/manifest.json` 的 `id` 字段读取。该 id 是插件包实例 UUID，随 acli 包版本/重装变化，**不是机器身份、也不参与部署匹配**：桥侧部署脚本按插件名覆盖 `plugin_register.json` 中的注册项，因此无需跨环境一致；本文档不记录具体现场 id。 |
| 显示名 | `日志收集` |
| 标题(中) | `日志收集` |
| 标题(英) | `Log Collect` |
| 描述(中) | `HCI 日志收集（P1 直传鉴权与打包稳定性加固版）` |
| 描述(英) | `HCI log collection (P1 direct-upload auth and zip stability hardening)` |
| 厂商 | `HTP` |
| 版本 | `1.0.2` |
| acli 版本 | `>=1.0.0` |
| source | 保存时后端会把内置覆盖强制归一为 `1`（官方包）；页面下拉在选中「覆盖内置插件」后为禁用状态，无需手动修改 |
| status / arch | 1 / 1（默认） |
| 变更说明(change_log) | `P1直传鉴权修复 + 打包稳定性与入口加固：remote_transfer.py 传输层透传 -u headers / -H 全局头 / basic_auth 到 /init_upload 与 /upload_chunk，401/403 不误报成功、失败原因脱敏写入 upload_error；sfd_main.py 写入 upload_error 并保留压缩包，zip 压缩独立捕获 stderr/stdout 尾部写入 error、压缩前记录源目录体量、打包失败写 failed+error 不再写 completed/100% 并保留源目录、修正空转上传日志；plugin 入口按 URL 隔离 headers、配置与命令行 headers 按字段合并、日志凭据脱敏。` |

脚本页：

| 字段 | 填写值 |
|---|---|
| 原始脚本(script_content) | 任意非空占位脚本即可（builtin_override 不会使用它）。可填：`#!/bin/bash\n# builtin_override：仅覆盖 extra_files 声明的文件。` |

附加文件（最终共 3 行；方式 B 点「+ 添加附加文件」三次，方式 A 替换原有两行 content 并新增 `plugin` 一行）：

| path | mode | content |
|---|---|---|
| `plugin` | 0755 | 复制仓库外交付目录中 plugin 全文（修复后的入口脚本） |
| `tools/lmt_collect_info/support_bundle_cluster/lib/remote_transfer.py` | 0644 | 复制仓库外交付目录中 remote_transfer.py 全文 |
| `tools/lmt_collect_info/sfd_main.py` | 0644 | 复制仓库外交付目录中 sfd_main.py 全文 |

参数与选项页：

| 字段 | 填写值 |
|---|---|
| 生效冒烟参数(smoke_args) | `progress`（log_collect 只读查询子命令，无任务时返回“任务不存在”亦属正常；不能填 `--help`） |
| 执行超时 | 300 |
| Tab 补全 / 帮助透传 / PID 锁 | 全部关闭 |

保存后页面会二次确认「覆盖内置插件」，确认即写不可变 revision 并发布（提示“规格已保存为 r2，将在客户下次触发 acli 同步时收敛到节点”）。

## 预期校验结果

保存成功后，页面该行应显示：

- 版本 `1.0.2`
- 类型 `内置覆盖`
- 规格 `已发布 r2`（当前测试环境已有 r1；首次导入的环境显示 `已发布 r1`）
- `spec_hash` 前 12 位：以页面实际生成为准。本清单参考生成值为 `36b24fdd1176`（基于示例 `plugin_uuid` 与上述脚本内容生成）；若沿用现有 r1 的 `plugin_uuid`，或脚本内容不同，hash 会不同，属正常且正确。

> 注意：spec_hash 覆盖规范化 spec 与全部编译文件内容；plugin_uuid 或脚本内容变化都会产生新 hash。以页面实际生成的 spec_hash 为准，不必强行对齐本清单数值。plugin_uuid 不影响部署匹配（按插件名覆盖注册项），不要把它当作收敛失败的根因去排查。

## 交付物索引

厂商插件源码与 spec 产物**不属于平台仓库**，仅作为本地交付物保存在仓库外目录（供手工导入页面，不进本仓库、不走 PR）。页面没有整份 JSON 粘贴导入入口，需按本清单字段逐项填写并粘贴脚本全文：

| 交付物（仓库外） | 用途 |
|---|---|
| `log_collect_hardening_v1.0.2.json` | 完整 spec 产物（含 descriptor，机器可读/留档） |
| `p1_auth_fix/plugin` | 修复版入口脚本 plugin（粘进 extra_files，mode 0755） |
| `p1_auth_fix/remote_transfer.py` | 修复版 remote_transfer.py（粘进 extra_files） |
| `p1_auth_fix/sfd_main.py` | 修复版 sfd_main.py（粘进 extra_files） |

平台仓库内仅保留通用工具（不含任何现场值或厂商源码）：

| 文件 | 用途 |
|---|---|
| `scripts/gen_log_collect_p1_auth_spec.py` | spec 生成脚本：现场 id 经 `--plugin-uuid` 传入，脚本不保存现场值；可复现、可校验，用平台 domain 层编译保证 spec_hash 一致 |

## 修复内容摘要

- `remote_transfer.py`：新增 `build_request_kwargs()` 从 `-u` headers / `-H` 全局头 / `basic_auth` 构造请求参数；`upload_init` 与 `chunk_upload` 全部透传；401/403 不误报成功、错误信息含 HTTP 状态与端点且对票据脱敏；失败原因写入 `TransferResult.upload_error`。
- `sfd_main.py`：`remote_transfer()` 汇总传输失败原因写入 `progress.json.upload_error`；成功才删包（保持原有语义）；异常兜底脱敏。
- 本地 mock 验收 5/5 通过；401 对抗性验收通过（不误报成功、保留包、票据脱敏）。

## 部署侧修复：容器型插件的自检通道（2026-12-22）

平台 spec 保存成功只写入事实源，节点生效依赖 `acli_sync` 第二阶段。现场实测该阶段对 `log_collect` 连续三次 `plugin_help_failed` 回滚，而 `netdoctor`/`lmt_check` 全部成功。

根因（实测，非推断）：

- bridge 的部署脚本经 `RunQuickCommandStreams`（`terminal_bridge/internal/sshx/session.go`）在**无 PTY** 的独立 SSH exec session 中执行；
- `log_collect` 是唯一 `manifest.container=asv-con` 且入口为 `#!/usr/bin/python` 的插件，日常由 `acli` 转发进 `asv-c` 容器（容器内 Python 2.7.13，`/usr/bin/python` 正常）；
- 部署态 `--help` 无法走日常容器入口，`help.out` 报 `错误：fork/exec /sf/data/local/acli/plugins/log_collect/plugin: no such file or directory`，触发回滚；`container:""` 的 bash/ELF 插件不受影响。

修复：`terminal_bridge/internal/acli/acli_plugin_deploy.go` 的部署脚本从节点 `manifest.json` 读取 `container`，非空时直接用节点自带 `container_exec -n <container> -c "<BASE>/<NAME>/plugin <args>" -d` 做帮助/冒烟自检（无 PTY 下实测可用），否则保留原 `acli` 路径；并针对 `container_exec` 容器缺失时仍返回 0 的缺陷补充输出校验（`container may not running` / `fork/exec`）。回滚、备份、摘要复核等不变量不变。

端到端验收（测试环境目标节点，无 PTY 实跑修复后渲染的部署脚本）：`ACP_RESULT status=success`、`ACP_SMOKE` 非空；`remote_transfer.py` sha256 `67d10d5a…`、`sfd_main.py` sha256 `b441bab2…` 与平台定义一致；`manifest.json.hash` 同步更新；`build_request_kwargs` 已出现在节点文件中。

### 二次加固：容器判据兜底、失败自证与防回退门禁（2026-12-22）

页面首次回归时，测试环境集群各节点的 `log_collect` 仍全部 `plugin_help_failed` 回滚。现场取证发现失败残留的 `help.out` 为 `错误：fork/exec /sf/data/local/acli/plugins/log_collect/plugin: no such file or directory`，即部署态仍走了无 PTY 的 `acli --help` 分支；而部署前备份的 `manifest.json` 却含 `"container": "asv-con"`，说明仅依赖现场 manifest 的单一判据存在时序脆弱性，且失败时桥日志只有一个笼统错误码，无法自证现场。

加固内容（均已实测）：

1. **容器判定三源兜底**：现场 `manifest.json` → 备份 `manifest.json` → 入口 `plugin` 首行 Python 解释器（Python 2 入口在宿主机无解释器，必在 `asv-con` 容器内运行）。对抗验证：抹掉某个节点 `manifest.json` 的 `container` 字段后，部署仍成功收敛，两个脚本哈希与平台一致。
2. **容器就绪前置校验**：`container_exec -n <container> -c "true" -d` 检测 `container may not running` / `can't get container`，直接归类 `plugin_container_unavailable`；不再把容器不可用伪装成帮助失败。
3. **错误分类与失败自证**：无 PTY / 入口缺失归类 `plugin_help_no_pty`；`finish()` 输出 `ACP_HELP_BEGIN/END` 块（回传 `help.out` 前 512 字节），桥端 `parseAcliPluginDeployResult` 解析并在 `acli_plugin_sync.host_failed` 日志携带 `help_output`。对抗验证：注入 `fork/exec` 输出后，日志精确报 `error=plugin_help_no_pty` 并带回原始现场。
4. **CI 防回退门禁**：`.github/workflows/build-terminal-bridge.yml` 增加 U1 步骤，对未压缩构建产物做二进制级标记校验（`plugin_selfcheck`、`CONTAINER_EXEC`、`ACP_HELP_BEGIN`、`plugin_help_no_pty`），杜绝旧版部署脚本被重新分发。

最终端到端验收：测试环境三节点 `remote_transfer.py` = `67d10d5aa5740aaeac78d7cb44934eb3223925f2a1723b142aebb2430b329291`、`sfd_main.py` = `b441bab289043be26aeca70c3b426d5035b5a72ea9bf7efb98de7b5304987ef7`，`build_request_kwargs` / `upload_error` 命中 `2/7`，`manifest.json.container` 均为 `asv-con`。

## v1.0.2 追加修复：打包失败误报与入口层加固（2026-12-22）

### 1. 打包失败（Q2026122101095，zip code:14）

现场三次两天采集全部 `use zip compress dir: ..., code: 14, error:`，`error` 恒空；失败后仍打印 `cluster task collect success!` 并把 `progress.json` 写为 `completed / 100%`。平台 `progress` 命令只有 `error` 字段非空才会显示“任务失败”，否则按“进行中”处理。

修复（`sfd_main.py`）：

- **独立捕获 zip stdout/stderr 尾部**：新增 `_run_cmd_with_stderr_capture()` 用临时文件重定向 stdout/stderr（避免管道阻塞），超时杀进程组；`use zip compress dir` 日志的 `error` 字段写入 stderr 尾部，stderr 为空时回退 stdout 尾部（容器内实测 Info-ZIP 的错误信息会写到 stdout，这正是旧 `error:` 恒空的直接原因）。
- **失败不写完成态**：压缩失败时 `progress.json` 写 `status: failed` + 非空 `error` + `progress: 90`，不写 `completed/100%`；`main()` 返回非 0 且不打印 `cluster task collect success!`。
- **保留源目录**：压缩失败不执行 `shutil.rmtree(result_dir)`，便于现场取证与重试；仅成功时清理。
- **压缩前体量证据**：新增 `_log_zip_source_stats()` 记录 `files/dirs/source_kb/free_kb/du/df`（仅记录、不阻断）。
- **空转交付日志**：zip 失败跳过上传与 chmod；`remote-urls` 为空或压缩包不存在时记录 `transfer skipped`，不再误打印 `remote file transfer has been executed`。
- **失败原因写入 upload_error**：压缩包不存在时 `remote_transfer()` 跳过并写 `upload_error`。

### 2. 插件入口层加固（上次复盘发现的非阻塞隐患）

修复（`plugin`）：

- **headers 按 URL 独立副本**：修复多个 `-u` 目标共享同一个 `global_headers` 字典，导致 `-L` 给某个目标设置请求头时污染同一进程内其他目标的问题。
- **命令行与配置文件按字段合并**：修复 `merge_remote_urls()` 中命令行空 `headers` / `basic_auth` 覆盖配置文件已有认证信息导致丢头的问题；同名键仍以命令行为准。
- **日志凭据脱敏**：`plugin` 下发命令日志、`sfd_main.py` 的 `Parameters` 与 `remote-urls` 日志不再输出完整 `Authorization` / `basic_auth.password`（Bearer / Basic / `p1.v1.` 票据统一替换为 `******`）。

### 3. 桥侧配套：允许内置覆盖显式声明 plugin

`terminal_bridge/internal/acli/acli_plugin_deploy.go` 原先对 `builtin_override` 无条件跳过 `plugin` 入口写入，导致规格声明覆盖 `plugin` 时节点摘要永远不匹配、同步反复覆盖却无法收敛。现改为：规格在 `extra_files` 中显式声明 `plugin` 时按声明写入并保留 `0755`；未声明时仍保留出厂原件。新增单测覆盖两种分支。

同时，`builtin_override` 不再整份写入平台编译的 `manifest.json`：平台 `build_manifest()` 生成的 `container` 恒为空，整份覆盖会抹掉出厂 manifest 的 `container` 运行属性，使容器型插件的 `acli` 命令无法转发进容器（直接 fork 宿主机入口报 `no such file or directory`）。设备侧从 `cp -a` 继承出厂 manifest 后重算 `.hash`，既保留 `container` 又保证文件摘要与规格一致；第三方插件仍正常写入 `manifest.json`。新增单测覆盖两条分支。

### 4. 离线验收（目标节点 `asv-c` 容器内 Python 2.7 实测，全部通过）

- `plugin` 双 URL + `-H` + `-L`：`url0` 使用特定头、`url1` 保留全局头且互不污染；配置 headers 不被命令行空 headers 覆盖。
- `sfd_main.py` 压缩成功：生成 zip、清理源目录；压缩失败（目标父目录不存在）：`code=15`，`error` 捕获到 `zip I/O error: No such file or directory`，源目录保留。
- 命令捕获：`stderr/stdout/exit code` 均正确返回。
- 日志脱敏：Bearer 票据与 password 均被掩码。
- 压缩失败时 `remote_transfer` 与 `change_result_permission` 均被跳过。

### 5. v1.0.2 文件摘要（与交付 spec 一致）

| 文件 | sha256 |
|---|---|
| `plugin` | `77778ac502ff06716e1b015eefcdc753f94405a2f5acd6ab5c0457ff89a5db84` |
| `tools/lmt_collect_info/support_bundle_cluster/lib/remote_transfer.py` | `ecf43e0025889a2da03a70e69c370d099178a217ed36910f6fbb0d782f1e2e34` |
| `tools/lmt_collect_info/sfd_main.py` | `2446ecde1e9dab89e221a11bc13cc5e52e34bfa4a793d495ba870f12eaa09d4d` |

### 6. 指定工单号弹框的插件同步时序约束

`LogCollectCaseDialog` 的「确定」顺序调整为：校验工单号格式 → 探测 bridge → `confirmLogCollectCase`（工单落库）→ 建立 SSH 会话。原因是 `connectSSH` 连接稳定后会立即触发 `checkAndSyncAcli()`，按输入工单号向平台申请插件同步票据；若此时新建工单尚未落库，平台 `verify_case_exists` 返回 404，前端 fail-soft 降级为空凭据，`acli_sync` 阶段二（插件收敛）被静默跳过。先建单再连接即可保证取票时工单已存在，新增工单场景下也能正常收敛到本清单的 v1.0.2 规格。由于工单落库时的 `sync-entry` 入口快检发生在 SSH 连接之前（`ssh_verified=false`），登录成功后会补跑一次 `syncLogCollectCaseEntry`，以维持「已登录同目标 HCI 时自动激活唯一生效客户端」的原有语义。

### 7. v1.0.3：补齐 5888 `/init_upload` 的 `sha256` 契约

**现场实证（Q2026122200000）**：dev 平台补配 `p1TicketSecret` 后，P1 票据签发与验签通过，但节点 `remote_transfer.py` 在 `/init_upload` 连续两次收到 `HTTP 400 /init_upload 400 Client Error: BAD REQUEST`，前端提示「直传失败，已自动切到平台中转续传」，最终由 P2 中转归档成功。用同款 P1 票据向 5888 做等价诊断请求，直接拿到响应体 `{"error":"sha256_required"}`；补上 `sha256` 后返回 `409 duplicate_archive`（`reason=sha256_matched`），证明票据与密钥均正确，唯一缺口是初始化请求缺少 `sha256` 字段。

**根因**：5888 `/init_upload` 强制要求 `sha256`（平台 P2 中转 `log_collect_relay_service.py` 已带该字段），而厂商 `remote_transfer.py` 的 `upload_init()` 只提交 `filename` 与 `file_size`。`upload_chunk` 的四个字段两侧一致，无需改动。

**修复（仅 `remote_transfer.py` +13 行，其余两文件与 v1.0.2 逐字节一致）**：新增 `_file_sha256()` 以 1MB 分块流式计算本地压缩包摘要，随 `filename`、`file_size` 一并提交到 `/init_upload`，避免数百 MB 压缩包一次载入内存。

| 文件 | sha256 |
|---|---|
| `plugin` | `77778ac502ff06716e1b015eefcdc753f94405a2f5acd6ab5c0457ff89a5db84` |
| `tools/lmt_collect_info/support_bundle_cluster/lib/remote_transfer.py` | `c47d4c00b098988c338617cbdd04a82fd33fad30d14d8ba052f12b98a4f67191` |
| `tools/lmt_collect_info/sfd_main.py` | `2446ecde1e9dab89e221a11bc13cc5e52e34bfa4a793d495ba870f12eaa09d4d` |

**页面导入**：编辑已有 `log_collect` 行，将 `version` 升为 `1.0.3`、`change_log` 补入「补齐 5888 /init_upload sha256 契约」，`extra_files` 中仅替换 `remote_transfer.py` 的 content 为 v1.0.3 产物；`plugin` 与 `sfd_main.py` 保持 v1.0.2 内容不变；`plugin_uuid` 仍从目标节点 `manifest.json` 的 `id` 读取。生成脚本 `scripts/gen_log_collect_p1_auth_spec.py` 已同步升版，v1.0.3 产物 `spec_hash=2371c4d9d42ad4308546b205230d083d7289dd2cd40a05f4eb35ef47faf4de71`。

**验收口径**：触发 P1 收集后，节点 `/sf/log/today/acli/plugins/log_collect/collection_log.log` 不再出现 `HTTP 400 /init_upload`，`/init_upload` 直接进入 `/upload_chunk`，归档状态在 5888 上确认成功。
