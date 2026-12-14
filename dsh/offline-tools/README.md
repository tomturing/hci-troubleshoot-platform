# DSH 离线专项源码

本目录保存与 DSH 镜像一起构建的解析器源码和固定依赖。

- `windump-linux/` 收录 WinDump-Linux 0.1.0 的 Python 源码、固定 vendor 包、SHA256 锁定表、构建脚本及许可说明。镜像在构建期校验 vendor，运行时由受控工具只读取当前案件的转储。符号库随部署按版本提供，未纳入仓库。
- `vdi/skills/` 收录 VDI-Auto-Remediation 1.0.0 的技能与解析脚本源码。规则包 `hci-diagnosis@1.5.0` 提供对应的业务流和参考知识。`support_vdi_check` 对授权单文件运行限定的文本候选判据，返回结果经原文回读后用于判断。其他格式按各自解析能力验证。
- 抓包分析由 DSH 插件的 `support_packet_analyze` 调用镜像内固定版本的 TShark，接受当前案件内的 `.pcap`、`.pcapng` 和 `.cap`。转储分析由 `support_dump_analyze` 调用本目录的 WinDump-Linux，接受 `.dmp`、`.mdmp` 和 `.hdmp`。两种工具均从同一案件授权根解析相对路径，可处理 `hci/` 与 `vdi/` 的相应材料，并向证据门禁提供来源绑定结果。

原始客户日志、转储、抓包和已采集符号留在案件材料或独立资源目录。构建源码和第三方许可随仓库管理。当前专项目标与验收见[专项设计](../hci-diagnosis-design/网络包与转储专项Agent设计.md)。
