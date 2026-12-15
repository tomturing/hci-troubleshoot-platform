# Windows 二进制日志离线解析器

本目录为 DSH 提供 EVTX、ETL 与 ProcMon XML 的固定离线解析能力。解析器只在 DSH 受控工具进程中运行，规则包 `hci-diagnosis-1.6.0` 的 `knowledge/` 专项 skill 仍为纯 Markdown/只读资料，不携带或执行分析脚本。

## 目录

| 路径 | 作用 |
|---|---|
| `windows_log_tools/` | 固定 CLI 与三个格式解析器，入口为 `python -m windows_log_tools` |
| `vendor/` | 构建期离线安装的四个纯 Python wheel |
| `tools.lock.json` | wheel 来源、版本、SHA256 与许可记录 |
| [scripts/install_tools.py](scripts/install_tools.py) | 构建期校验 vendor 完整性与哈希 |
| `tests/` | 真实 EVTX/ETL 小样本、合成 ProcMon XML、过滤/截断/损坏/CLI 测试 |
| [docs/licenses/](docs/licenses/) 与 [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md) | 第三方来源、构建方式与许可 |

## DSH 工具对应关系

| 格式 | DSH 工具 | 主要筛选参数 |
|---|---|---|
| `.evtx` | `support_evtx_analyze` | `start_time`、`end_time`、`event_ids`、`levels`、`provider`、`channel`、`keyword`、`max_events` |
| `.etl` | `support_etl_analyze` | `start_time`、`end_time`、`max_chunks` |
| ProcMon `.xml` | `support_procmon_analyze` | `process`、`pid`、`operation`、`result`、`failed_only`、`keyword`、`time_start`、`time_end`、`max_events`、`max_scan_events` |

三个工具都从当前会话授权的案件根解析相对路径，校验扩展名和源文件大小，计算 SHA-256，解析后再次核对源文件大小与 mtime；结果通过统一的 `E:` citation 进入 `flow-gate` 证据账本，并由 `hci_evidence_status` / `hci_finalize` 复核来源。

## 输出契约

CLI 固定为：

```text
python -m windows_log_tools <evtx|etl|procmon> \
  --input <授权文件路径> --output <临时 JSON 路径> --options '<JSON 对象>'
```

JSON 顶层包含 `schema_version=1`、`format`、`parser`、`status`、`summary`、`coverage`、`limitations`、`facts`，EVTX/ETL/ProcMon 分别附带有界 `events` 或结构化摘要。`facts` 是稳定排序、去除了临时路径与运行耗时的证据行，用于生成可复核的 citation。

| 状态 | 含义 |
|---|---|
| `complete` | 已完成请求文件的扫描；仍可能按筛选条件返回零条事件 |
| `partial` | 已产生可用结果，但存在截断、解析错误、扫描期限、分块预算或采样限制 |
| `empty` | 源文件为零字节 |
| `parser_failed` | 文件头/格式不成立或解析器无法产生可用结果 |
| `unavailable` | 运行环境中缺少解析依赖 |
| `timeout` | DSH Node 侧在总时限内终止了 Worker，未签发引用 |

`partial` 或 `complete` 且存在 `facts` 时签发 E 引用；`parser_failed`、`unavailable`、`timeout`、`empty` 不签发引用。

## 解析边界

- EVTX：使用 `python-evtx 0.8.0`，读取文件头、声明/实际 chunk、记录时间范围、`summary` 与筛选后的代表性事件；不把原始 XML 整份返回给模型。时间筛选优先使用 `System/TimeCreated`，缺失时回退到记录头时间。
- ETL：使用 `etl-parser 1.0.1` 的 kernel/ETW 基础结构，按 chunk 流式读取，避开 `etl.parsers.etw` 下数百个未使用的 provider 解析器；时间戳按文件头 `BootTime`/`PerfFreq` 的 QPC 基准换算。返回 CPU 采样、内存事件数（不是字节占用）、磁盘 IO、进程/线程、模块加载与 ETW provider 摘要；不对 UI 帧耗时等缺失维度作推断。
- ProcMon XML：只使用 Python 标准库 `xml.etree.ElementTree.iterparse` 流式解析，逐个释放 `process` / `event` 元素；累计摘要并保留有限数量代表性事件。`time_start` / `time_end` 只表示本地 `Time_of_Day` 的时段，不虚构日期。
- 所有解析器都有 Node 进程组超时、输出大小上限、Worker 内部期限、事实条数/单行长度上限；不执行输入文件中的任何内容，不访问网络。

## 依赖与构建

`vendor/` 中的 `python-evtx 0.8.0`、`hexdump 3.3`、`etl-parser 1.0.1`、`construct 2.10.70` 均为纯 Python wheel。镜像构建期先运行 [scripts/install_tools.py](scripts/install_tools.py) 校验全部 SHA256，再用 `pip install --no-index --find-links=...` 安装到 `/opt/windows-log-venv`；运行期不联网下载。

本地测试可直接把 `vendor/*.whl` 加入 `PYTHONPATH`，无需 pip 安装：

```bash
python3 -m unittest discover -s dsh/offline-tools/windows-log-tools/tests -p 'test_*.py'
node --test dsh/dsh_v2_plugins/hci-weknora-diagnosis/tests/*.test.mjs
```
