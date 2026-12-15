# DSH 离线专项源码

本目录保存与 DSH 镜像一起构建的解析器源码和固定依赖。

- `windump-linux/` 收录 WinDump-Linux 0.1.0 的 Python 源码、固定 vendor 包、SHA256 锁定表、构建脚本及许可说明。镜像在构建期校验 vendor，运行时由受控工具只读取当前案件的转储。符号库随部署按版本提供，未纳入仓库。
- 抓包分析由 DSH 插件的 `support_packet_analyze` 调用镜像内固定版本的 TShark，接受当前案件内的 `.pcap`、`.pcapng` 和 `.cap`。转储分析由 `support_dump_analyze` 调用本目录的 WinDump-Linux，接受 `.dmp`、`.mdmp` 和 `.hdmp`。两种工具均从同一案件授权根解析相对路径，可处理 `hci/` 与 `vdi/` 的相应材料，并向证据门禁提供来源绑定结果。
- `windows-log-tools/` 收录 EVTX、ETL、ProcMon XML 的固定离线 Worker、四个纯 Python vendor wheel、SHA256 锁定表、安装校验脚本与测试。`support_evtx_analyze`、`support_etl_analyze`、`support_procmon_analyze` 分别按时间/事件/进程/操作等条件返回有界摘要和代表性事件，并进入 E 证据账本与收尾复核。
- VDI 文本日志分析由 DSH 结合规则包 skill 文档和当前工单材料完成；规则包不保存或执行 VDI Python/Shell 分析器。日志读取约定、二进制格式工具路由和技能边界见 [VDI 日志读取](../dsh_cockpit-rules/hci-diagnosis-1.6.0/knowledge/vdi/LOG_READING.md) 与 [工具约定](../dsh_cockpit-rules/hci-diagnosis-1.6.0/knowledge/vdi/KB/tooling.md)。

原始客户日志、转储、抓包、二进制事件/trace/ProcMon XML 和已采集符号留在案件材料或独立资源目录。构建源码、锁定依赖和第三方许可随仓库管理。当前专项目标与验收见[专项设计](../hci-diagnosis-design/网络包与转储专项Agent设计.md)及[融合架构 §15.4.2](../hci-diagnosis-design/architecture-design.md)。
