# log_collect P1 直传鉴权修复 —— 管理页面导入清单

> 工单：`Q2026121600687`
> 用途：在「工具管理 → acli 插件」页面手工新增/覆盖 `log_collect` 插件规格（测试环境手工导入、生产环境同法导入）。
> 配套修复说明：`docs/solution/events/2026-12-17-acli-log_collect直传认证头修复说明.md`（已在 main）。
> 生成来源：`scripts/gen_log_collect_p1_auth_spec.py`（spec 由平台 domain 层编译，spec_hash 与服务端逐字节一致）。

## 为什么是「覆盖内置插件」而不是「新增」

`log_collect` 是 HCI 出厂 7 个内置插件之一（`BUILTIN_PLUGINS` 含 `log_collect`）。平台校验禁止用 `third_party` 新增与内置插件重名，因此页面必须选 **「覆盖内置插件」（builtin_override）**。该模式语义：设备侧收敛时先 `cp -a` 保留出厂完整目录，只覆盖本清单声明的 2 个脚本，其余 92 个出厂资产原样保留，冒烟失败自动回滚。

## 页面填写字段（逐项照填）

点「新增插件」→ 基本信息页：

| 字段 | 填写值 |
|---|---|
| 更新模式 | **覆盖内置插件**（builtin_override） |
| 插件名 | `log_collect` |
| 现场注册项原 id（plugin_uuid） | 填目标节点 `/sf/data/local/acli/plugins/log_collect/manifest.json` 当前的 `id`。该 id 随 acli 包版本/重装变化（实测 24 同一台机器两次读出 `191b0095…` 与 `16cd3f0a…`），**不是机器身份、也不参与部署匹配**：桥侧部署按插件名覆盖注册项（`acli_plugin_deploy.go:440`），因此不必追求跨环境一致；本清单不硬编码现场值。 |
| 显示名 | `日志收集` |
| 标题(中) | `日志收集` |
| 标题(英) | `Log Collect` |
| 描述(中) | `HCI 日志收集（P1 直传鉴权修复版）` |
| 描述(英) | `HCI log collection (P1 direct-upload auth fix)` |
| 厂商 | `HTP` |
| 版本 | `1.0.1` |
| acli 版本 | `>=1.0.0` |
| source | 选内置覆盖后自动置 1（官方包），通常不可编辑 |
| status / arch | 1 / 1（默认） |
| 变更说明(change_log) | `P1直传鉴权修复：remote_transfer.py 传输层透传 -u headers / -H 全局头 / basic_auth 到 /init_upload 与 /upload_chunk；401/403 不误报成功、失败原因脱敏写入 upload_error；sfd_main.py 将上传失败原因写入 progress.json.upload_error 并保持压缩包。` |

脚本页：

| 字段 | 填写值 |
|---|---|
| 原始脚本(script_content) | 任意非空占位脚本即可（builtin_override 不会使用它，入口保留出厂原件）。可填：`#!/bin/bash\n# builtin_override：仅覆盖 extra_files 声明的脚本。` |

附加文件（点「+ 添加附加文件」两次）：

| path | mode | content |
|---|---|---|
| `tools/lmt_collect_info/support_bundle_cluster/lib/remote_transfer.py` | 0644 | 复制仓库外交付目录中 remote_transfer.py 全文（见文末「交付物索引」） |
| `tools/lmt_collect_info/sfd_main.py` | 0644 | 复制仓库外交付目录中 sfd_main.py 全文（见文末「交付物索引」） |

参数与选项页：

| 字段 | 填写值 |
|---|---|
| 生效冒烟参数(smoke_args) | `progress`（log_collect 只读查询子命令，无任务时返回“任务不存在”亦属正常；不能填 `--help`） |
| 执行超时 | 300 |
| Tab 补全 / 帮助透传 / PID 锁 | 全部关闭 |

保存后页面会二次确认「覆盖内置插件」，确认即写不可变 revision 并发布。

## 预期校验结果

保存成功后，页面该行应显示：

- 版本 `1.0.1`
- 类型 `内置覆盖`
- `spec_hash` 前 12 位：`db7e0027acbd`

> 注意：spec_hash 覆盖规范化 spec 与全部编译文件内容；plugin_uuid 或脚本内容变化都会产生新 hash，这是正常且正确的。以页面实际生成的 spec_hash 为准，不必强行对齐本清单数值。plugin_uuid 不影响部署匹配（按插件名覆盖注册项），不要把它当作收敛失败的根因去排查。

## 交付物索引

厂商插件源码与 spec 产物**不属于平台仓库**，仅作为本地交付物保存在仓库外目录（供手工导入页面，不进本仓库、不走 PR）：

| 交付物（仓库外） | 用途 |
|---|---|
| `log_collect_p1_auth_fix.json` | 完整 spec 产物（含 descriptor，机器可读/留档） |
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

- bridge 的部署脚本经 `RunQuickCommandStreams`（`internal/sshx/session.go:1391`）在**无 PTY** 的独立 SSH exec session 中执行；
- `log_collect` 是唯一 `manifest.container=asv-con` 且入口为 `#!/usr/bin/python` 的插件，日常由 `acli` 转发进 `asv-c` 容器（容器内 Python 2.7.13，`/usr/bin/python` 正常）；
- 部署态 `--help` 无法走日常容器入口，`help.out` 报 `错误：fork/exec /sf/data/local/acli/plugins/log_collect/plugin: no such file or directory`，触发回滚；`container:""` 的 bash/ELF 插件不受影响。

修复：`terminal_bridge/internal/acli/acli_plugin_deploy.go` 的部署脚本从节点 `manifest.json` 读取 `container`，非空时直接用节点自带 `container_exec -n <container> -c "<BASE>/<NAME>/plugin <args>" -d` 做帮助/冒烟自检（无 PTY 下实测可用），否则保留原 `acli` 路径；并针对 `container_exec` 容器缺失时仍返回 0 的缺陷补充输出校验（`container may not running` / `fork/exec`）。回滚、备份、摘要复核等不变量不变。

端到端验收（24 节点，无 PTY 实跑修复后渲染的部署脚本）：`ACP_RESULT status=success`、`ACP_SMOKE` 非空；`remote_transfer.py` sha256 `67d10d5a…`、`sfd_main.py` sha256 `b441bab2…` 与平台定义一致；`manifest.json.hash` 同步更新；`build_request_kwargs` 已出现在节点文件中。
