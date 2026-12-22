# 本地工具与受控读取约定

规则包内不包含 Python/Shell 分析脚本，也不执行本机工具探测。日志由 ticket-sync 或上传前资料整理展开后，DSH 使用当前工单绑定的受控 support 工具读取和分析。

## 1. 通用约定

1. 路径限定在当前工单授权根内，使用 support_bundle_map / support_inventory 盘点，再按目录、实例和文件 pattern 缩小范围。
2. 文本读取使用 support_search 定向检索、support_read 回读原文；归档和 SQLite 分别使用 support_archive_* / support_sqlite_*。
3. 抓包使用 `support_packet_analyze`，转储使用 `support_dump_analyze`；原始 `.evtx`、`.etl`、ProcMon XML 分别使用 `support_evtx_analyze`、`support_etl_analyze`、`support_procmon_analyze`。结果仍须核对返回的代表性事件、来源字段与覆盖限制。
4. 报告在当前会话按 DSH 报告要求输出，并注明来源路径、原文与缺口；不写本机临时脚本或依赖本地 output 目录。

## 2. 工具能力与边界

| 能力 | DSH 入口 | 说明 |
|---|---|---|
| 工单目录盘点 | support_bundle_map / support_inventory | 识别 HCI/VDI 组件、实例、格式和文件清单 |
| 文本取证 | support_search / support_read | 字面检索与原文回读；覆盖不完整时记录 partial |
| 抓包分析 | support_packet_analyze | 离线读取 PCAP/PCAPNG 字段与覆盖 |
| 转储分析 | support_dump_analyze | 离线读取 Windows DMP/MDMP/HDMP 字段与限制 |
| EVTX 分析 | support_evtx_analyze | 流式读取 Windows 事件日志；支持时间、Event ID、级别、Provider、Channel、关键字筛选与代表性事件 |
| ETL 分析 | support_etl_analyze | 流式读取 WPR/xperf 跟踪；返回时间元数据、CPU/内存/磁盘 IO/进程/模块/ETW 摘要与采样限制 |
| ProcMon 分析 | support_procmon_analyze | 流式扫描大型 ProcMon XML；先全局摘要，再按进程、PID、操作、结果、失败事件、关键字或时段筛选 |
| 归档读取 | support_archive_inventory / search / read | 读取受支持归档成员 |
| SQLite 读取 | support_sqlite_schema / support_sqlite_query | 只读查询工单内数据库 |

原始 `.evtx`、`.etl` 和大型 ProcMon XML 不再作为“只能索取文本摘要”的格式缺口：DSH 使用上表对应的受控离线工具解析，再把摘要与代表性事件作为现场证据。工具返回 `unavailable`、`parser_failed`、`partial`、`timeout` 或 `empty` 时，按实际状态记录覆盖缺口，不执行本地 Python/Shell 脚本，也不虚构解析结果。

## 3. 外部依赖

WinDbg、Wireshark、WPR/xperf 等上游交互方式不再由规则包直接调用。当前运行时分别由 `support_dump_analyze`、`support_packet_analyze`、`support_evtx_analyze`、`support_etl_analyze` 和 `support_procmon_analyze` 提供离线解析；不可用时按当前环境能力记录降级，不硬编码工具前缀或本机路径。
