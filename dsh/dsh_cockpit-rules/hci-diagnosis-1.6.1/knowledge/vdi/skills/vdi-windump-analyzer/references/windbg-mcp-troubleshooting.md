# windbg-mcp 工具不可见时的排查流程

本文件详细说明当 `SearchExtraTools` 搜索 windbg 相关工具失败时的排查步骤。主 SKILL.md 只保留核心提示"工具找不到时参考此文件"。

## 症状

调用 `SearchExtraTools` 搜索 `windbg` / `open_windbg_dump` / `cdb` / `dump debugger` 等关键词都返回 "No matching deferred tools found",但 settings.json 中已配置 `mcpServers.windbg`。

## 🚨 关键实战发现(2026-07-18 验证)

本机环境中 windbg-mcp 工具的**真实前缀是 `mcp__mcp_windbg__`(双 mcp_ 前缀)**,而非 `mcp__windbg__`。`select:` 精确名查询对前缀错配会直接返回 "No matching deferred tools found",但**关键词搜索**不依赖前缀准确性,可成功定位真实工具名。

| 查询方式 | 示例 | 实战结果 (2026-07-18) |
|---------|------|----------------------|
| ❌ 精确名查(单前缀) | `select:mcp__windbg__open_windbg_dump,mcp__windbg__run_windbg_cmd` | **失败**: "No matching deferred tools found" |
| ✅ 关键词搜索 | `windbg dump mcp open_windbg_dump` | **成功**: 返回 `mcp__mcp_windbg__open_windbg_dump` 等 7 个工具 |

**优先策略**: 当按精确名 `select:` 查询失败时,**立即改用关键词搜索** `windbg dump mcp open_windbg_dump`。每次新会话开始时,**应先关键词搜索确定实际工具前缀**,不要凭记忆假设。

## 排查步骤(按顺序执行)

### 1. 核对 settings.json 配置一致性 ⭐ 最常见根因

- 检查 `mcpServers` 字段中的键名(如 `windbg`)
- 检查 `enabledMcpjsonServers` 数组中的条目(如 `windbg`)
- ⚠️ **致命坑**: 两者必须**完全一致**。曾出现过 `mcpServers.windbg` vs `enabledMcpjsonServers: ["mcp_windbg"]` 的不一致,导致 MCP 服务器进程虽然运行(`mcp-windbg.exe` 在 tasklist 中可见),但工具未被注册到 LLM 工具列表
- 修复方法: 编辑 `C:\Users\Administrator\.costrict\settings.json`,把 `enabledMcpjsonServers` 中的名称改为与 `mcpServers` 键名一致

### 2. 确认 mcp_windbg Python 包已安装

```bash
ls "/c/Program Files/Python/Lib/site-packages/mcp_windbg/" 2>/dev/null
# 应该看到 server.py、cdb_session.py、__main__.py、prompts/ 等
```

### 3. 确认 cdb.exe 路径存在

```bash
ls "/c/Program Files (x86)/Windows Kits/10/Debuggers/x64/cdb.exe" 2>/dev/null
```

### 4. 确认 MCP 服务器进程在运行(侧面验证配置已被读取)

```bash
tasklist | grep -i -E "mcp-windbg|cdb"
# 应该看到 mcp-windbg.exe 和(如有活跃会话)cdb.exe
```

### 5. 查看 server.py 注册的工具名(用于了解工具的实际名称)

```bash
Grep pattern="name=\"open_windbg_dump\"|name=\"run_windbg_cmd\"|name=\"close_windbg_dump\"|name=\"send_ctrl_break\"|name=\"list_windbg_dumps\""
     path="/c/Program Files/Python/Lib/site-packages/mcp_windbg/server.py"
     output_mode="content" -n=true
```

windbg-mcp 实际注册的原始工具名是: `open_windbg_dump`、`open_windbg_remote`、`run_windbg_cmd`、`send_ctrl_break`、`close_windbg_dump`、`close_windbg_remote`、`list_windbg_dumps`

### 6. CoStrict 中的工具命名规则

CoStrict 给 MCP 工具加 `mcp__<mcpServers键名>__` 前缀,其中 `<mcpServers键名>` 是 settings.json 中 `mcpServers` 字段下的实际键名。例如:
- 若 settings.json 中是 `mcpServers.mcp_windbg` → CoStrict 工具名为 `mcp__mcp_windbg__open_windbg_dump` (本机实测 ✅,2026-07-18 验证)
- 若 settings.json 中是 `mcpServers.windbg` → 工具名为 `mcp__windbg__open_windbg_dump`
- 🚨 **不要假设前缀**,永远以 SearchExtraTools 关键词搜索返回的为准。

### 7. 🚨 关键限制: MCP 工具在会话启动时加载

- 修改 `enabledMcpjsonServers` 后,**当前会话无法立即看到新工具**
- 必须重启 CoStrict 会话(退出当前会话再启动新会话)
- 重启后用 `SearchExtraTools query="windbg dump mcp open_windbg_dump"` 应该能找到

### 8. 重启后调用 MCP 工具的方式

```
ExecuteExtraTool({
  "tool_name": "mcp__mcp_windbg__open_windbg_dump",
  "params": {
    "dump_path": "C:\\DUmp\\vmdumpcore.dmp",
    "include_modules": true,
    "include_stack_trace": true,
    "include_threads": false,
    "timeout": 3600
  }
})
```

## Bash Fallback 命令模板(仅在 MCP 工具完全无法加载时使用)

当 windbg-mcp 工具完全无法加载时,可以直接通过 Bash 调用 cdb.exe 执行单次分析(不保留会话,每次都重新加载 dump,超大 dump 会非常慢):

```bash
# 单次执行模式(适合小型 dump)
"/c/Program Files (x86)/Windows Kits/10/Debuggers/x64/cdb.exe" \
  -y "srv*d:\\Symbols*http://10.70.48.40/symbols*http://mirrors.sangfor.org/nexus/repository/win-symbols" \
  -z "<dump_path>" \
  -c ".reload /f;!analyze -v;q"
```

对于 51GB 这种超大 dump,单次 cdb.exe 加载可能需要 30 分钟以上,**强烈建议先修复 MCP 工具加载问题**,再用持久化会话分析。

## 已知环境配置(本机)

- **mcp_windbg Python 包路径**: `C:\Program Files\Python\Lib\site-packages\mcp_windbg\`
- **cdb.exe 路径**: `C:\Program Files (x86)\Windows Kits\10\Debuggers\x64\cdb.exe`
- **符号路径**: `srv*d:\Symbols*http://10.70.48.40/symbols*http://mirrors.sangfor.org/nexus/repository/win-symbols`
- **CoStrict settings.json**: `C:\Users\Administrator\.costrict\settings.json`
- **MCP 工具完整名(本机实测 2026-07-18)**:
  - `mcp__mcp_windbg__open_windbg_dump`
  - `mcp__mcp_windbg__run_windbg_cmd`
  - `mcp__mcp_windbg__close_windbg_dump`
  - `mcp__mcp_windbg__send_ctrl_break`
  - `mcp__mcp_windbg__list_windbg_dumps`
  - `mcp__mcp_windbg__open_windbg_remote`
  - `mcp__mcp_windbg__close_windbg_remote`
  - ⚠️ 注意: 双 `mcp_` 前缀(`mcp__mcp_windbg__`)是本机特定配置,新环境请用关键词搜索确认真实前缀。

## windbg-mcp 超时设置指南

不同命令的耗时差异很大,必须设置合理的超时值:

| 命令类型 | 推荐超时 | 示例命令 |
|---------|---------|---------|
| 快速查询 | 60s | `lm`, `~`, `r`, `.lastevent` |
| 中等分析 | 300s | `!analyze -v`, `!process 0 0`, `!vm`, `!locks` |
| 深度分析 | 3600s | `!process 0 7`, `~*k`, `!stacks`, `!stacks2` |
| 全量扫描 | 3600s | `!stacks Ntfs!NtfsCommonCreate`, 超大 dump 的 `!runaway` |
