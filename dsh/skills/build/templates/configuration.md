# 配置说明（DSH 诊断部署版）

本部署**没有** `config.ini`，也不保存任何远程凭据：日志由平台 `ticket-sync` 预先同步，代码仓库不可用。全部配置通过环境变量注入，脚本均有默认值。

## 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `AT_TICKET_ROOT` | `/data/tickets` | 工单目录根。每个工单一目录：`<root>/<icare-id>/`，只读挂载 |
| `AT_DATA_DIR` | `<skill-dir>/assets/data` | 可写数据目录：KB 案例库 `cases/`、日志索引 `log_index.json`、根因库 `root_cause_store.jsonl`、索引改进记录。指向技能目录之外时，首次运行自动从包内 `assets/data` 播种 |
| `AT_REPORTS_DIR` | `<skill-dir>/reports` | 报告输出目录 |
| `DATA_DIR` | `$AT_DATA_DIR` | 低层覆盖（脚本内部使用），一般不需要设置 |
| `LOG_DIR` | `$AT_TICKET_ROOT/<icare-id>` | 单个工单的日志目录（`stage1`、`env_collector` 使用） |
| `AT_`… 之外的历史变量 | — | `CODE_DIR`、`REMOTE_HOST`、`REMOTE_USER`、`REMOTE_PASSWORD`、`ZIP_PASSWORD` 在本部署**无意义**，脚本不会再读取远程凭据 |

### 推荐的部署注入

DSH 诊断实例建议在 `values` 的 `pluginEnv`（或容器 `env`）中设置：

```yaml
- name: AT_TICKET_ROOT
  value: /data/tickets
- name: AT_DATA_DIR
  value: /work/ai-troubleshoot/data      # 技能根之外的持久目录
- name: AT_REPORTS_DIR
  value: /work/ai-troubleshoot/reports
```

目的：技能包本身保持只读（可整体替换/回滚），运行期产生的数据与报告落在独立目录。

## 目录约定

```
<skill-dir>/                       技能包（只读，版本化）
├── SKILL.md
├── references/                    按需加载的参考文档
├── templates/                     报告 / 案例模板
├── assets/data/                   KB 案例库、日志索引（作为 AT_DATA_DIR 的播种源）
└── scripts/
    ├── lib/config.sh              路径与公共函数
    ├── lib/section_extractor.py   报告章节抽取
    └── bin/*.sh                   流水线与自进化脚本

$AT_TICKET_ROOT/<icare-id>/        工单日志包（只读）
$AT_DATA_DIR/                      运行期数据（可写）
$AT_REPORTS_DIR/<icare-id>/        报告（可写）
```

## 运行时依赖

- `bash`、`find`、`grep`、`sed`、`awk`、`sort`、`uniq`、`zcat`（容器内已具备）
- `python3`（仅标准库：`json`、`re`、`glob`、`gzip`、`zipfile`、`datetime`、`collections`）
- **不需要**：`git`、`scp`、`ssh`、`sshpass`、`curl`、`unzip`、`zip`

## 与原始技能包的差异

| 项 | 原始（内网版） | 本部署 |
|---|---|---|
| 日志获取 | `log_fetcher.sh` 通过 SCP/HTTPS/FTP 拉取并解压 | 直接读取平台同步好的工单目录 |
| 代码分析 | `clone_repos.sh` / `switch_branch.sh` 拉取并切换代码分支 | 关闭；`code_refs` 仅作热点证据 |
| 凭据 | `config.ini` 保存远程主机账号口令 | 无任何凭据 |
| 自进化写入 | 会追加到 `references/hci-logs-reference.md` | 改进记录写到 `$AT_DATA_DIR/hci-logs-reference-changelog.md` |
| 已移除脚本 | — | `log_fetcher.sh`、`clone_repos.sh`、`switch_branch.sh`、`vt_repos.sh`、`migrate_root_cause_store.sh`、`run_p0_regression.sh`、`index.sh` |
