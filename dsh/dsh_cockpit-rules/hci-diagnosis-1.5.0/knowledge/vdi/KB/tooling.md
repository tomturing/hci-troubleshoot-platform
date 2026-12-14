# 本地工具 / MCP 依赖与调用约定

> 旧版 SKILL 中写死 `C:\Users\Administrator\.claude\skills\...`、`E:\...\AI分析报告目录\...` 等路径，在新框架中一律**禁止**。
> 本文件定义统一约定；`tools/env_check.py` 负责在本机探测实际可用路径。

## 1. 通用约定

1. **路径解析**：所有脚本相对自身定位（Skill Root → Workspace Root），配置读 `config/framework.json`。
2. **报告输出**：统一写 `<workspace>/VDI-Auto-Remediation/output/<case_id>/`，不再写 `E:\Users\...\Desktop`。
3. **依赖探测**：调用任何外部工具前先跑 `python tools/env_check.py --json`；缺失时降级并在报告 `warnings` 说明。
4. **Python**：优先 `python`，Windows 无 `python` 时回退 `py -3`；禁止假定 Python 3.14 的绝对路径。
5. **临时文件**：放系统临时目录（`tempfile.gettempdir()`）或案例目录下 `tmp/`，分析后清理。

## 2. 依赖清单

| 依赖 | 用途 | 相关 SKILL | 探测方式 | 缺失降级 |
|---|---|---|---|---|
| `unzip` / `tar` / Python `zipfile` | 日志包解压 | `vdi-log-normalizer`、`extract_case.py` | `shutil.which` / 内置模块 | 无：核心能力，必须可用 |
| `unrar` / 7-Zip | `.rar` / `.7z` 解压 | 各 SKILL 压缩包预处理 | `shutil.which` / 常见安装路径 | 提示用户先手动解压 |
| 7-Zip | Windows 上 `.7z`/`.rar` | `network-packet-analyzer`、`win-logs-analyzer` | 常见路径 + PATH | 改用 Python 库或提示手动解压 |
| Python `python-evtx` | evtx 转 Markdown | `win-logs-analyzer` | `importlib.util.find_spec` | 提示 `pip install python-evtx`，本轮跳过 |
| **WinDbg MCP** | dump 分析 | `vdi-windump-analyzer` | 运行时工具搜索 `windbg` | 无法分析 dump，报告标注「需 WinDbg MCP」 |
| **Wireshark MCP** | 抓包分析 | `network-packet-analyzer` | 运行时工具搜索 `wireshark` | 无法分析 pcap，报告标注「需 Wireshark MCP」 |
| `codebase-memory` MCP | 代码调用链（原框架） | 暂未纳入本框架 | — | 相关分析改为日志侧证据 |

## 2.1 MCP 运行时探测与当前环境状态

`env_check.py` 由 Python 执行，**无法探测 MCP 是否可用**；它只从 `config/framework.json` 的 `mcp_dependencies`
读取并打印「期望工具名 + 环境变量 + 降级策略」。真正的连通性必须由 Agent 在会话内按以下步骤确认：

1. 在会话内做工具搜索（关键词 `windbg` / `wireshark`），列出实际可用的工具全名与前缀。
2. 与 `mcp_dependencies.<name>.expected_tools` 对照，记录命中和缺失。
3. **禁止硬编码工具前缀**（历史环境出现过双 `mcp_` 前缀，如 `mcp__mcp_windbg__`，以搜索结果为准）。
4. 命中 → 按第 3/4 节调用约定执行；缺失 → 按表中「缺失降级」处理，并在报告 `warnings` 写明。

**2026-12-05 实测状态**：当前环境 `list_installed_plugins` 返回「No connectors installed」，工具搜索也未发现
WinDbg / Wireshark MCP。因此两类技能目前均走降级路径：

| MCP | 当前状态 | 影响技能 | 降级行为 |
|---|---|---|---|
| WinDbg MCP | 不可用 | `vdi-windump-analyzer` | 不执行 dump 命令；报告标注「需 WinDbg MCP」，仅给出基于文件元数据/日志的有限判断 |
| Wireshark MCP | 不可用 | `network-packet-analyzer` | 不解析 pcap 内容；报告标注「需 Wireshark MCP」，仅给出基于文件名/时间范围的有限判断 |

后续接入连接器后，只需重新做工具搜索并按实际前缀调用，无需修改 SKILL 中的路径。

## 3. WinDbg MCP 调用约定（vdi-windump-analyzer）

- 工具前缀**以运行时搜索结果为准**，不要硬编码 `mcp__mcp_windbg__`。历史环境出现过双 `mcp_` 前缀。
- 核心工具：`open_windbg_dump`（加载）、`run_windbg_cmd`（执行命令）、`close_windbg_dump`（释放）、`send_ctrl_break`（超时中断）、`list_windbg_dumps`。
- 连接参数从环境变量读取：`WINDBG_MCP_URL`、`WINDBG_MCP_TOKEN`；不要写进 SKILL 或配置提交。
- 大 dump 命令超时：快速查询 60s、`!analyze -v` 300s、`~*k`/`!stacks` 3600s；超时先 `send_ctrl_break`，无响应再关闭重开。
- SKILL 内的分析 SOP（场景识别、红线、BLOCKER）保持不变，只替换「工具调用约定」中的路径。

## 4. Wireshark MCP 调用约定（network-packet-analyzer）

- 工具前缀以运行时搜索为准；核心工具：`wireshark_open_file`、`wireshark_get_file_info`、`wireshark_quick_analysis`、`wireshark_get_packet_details`、`wireshark_filter_save` 等。
- 分析前必须确认抓包覆盖范围、时间点、snaplen；TTL 分析优先于 TCP 重传分析。
- 报告写 `<workspace>/VDI-Auto-Remediation/output/<case_id>/`，不再写 `E:\...`。

## 5. 报告转换（Markdown → HTML）

- 统一使用 [skills/shared/md_to_html.py](../skills/shared/md_to_html.py)（相对路径，随技能分发）。
- 调用示例：`python skills/shared/md_to_html.py <md文件> --title "分析报告"`。
- 若脚本不可用，生成自包含 HTML（内联 CSS、无外部 CDN），文件名与 md 一致。

## 6. ProcMon 扫描器

- 脚本：[skills/procmon-log-analyzer/scripts/procmon_scanner.py](../skills/procmon-log-analyzer/scripts/procmon_scanner.py)（相对路径）。
- 大 XML 必须先 `--mode summary`，再按进程 `--mode process`；禁止直接读原始 XML。
- 输出 JSON 放案例目录 `tmp/`，分析结束清理。

## 7. 变更记录

- 2026-12-05：移除所有 `C:\Users\Administrator\.claude\skills\...`、`E:\Users\Administrator\Desktop\AI分析报告目录\...`、`/c/Users/Administrator/...` 硬编码，改为本约定。
