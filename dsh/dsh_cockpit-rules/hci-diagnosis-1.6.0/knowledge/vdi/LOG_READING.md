# VDI 日志读取与端类型识别

工单目录以《HCI 诊断技术架构》§15.1 的 `Q2001010100001/vdi` 为准，保留原始中文组件目录、实例目录和各端日志子目录。VDI-Auto-Remediation 下载包 `1.1.0`（包内变更记录顶部为 `1.3.0`）提供日志锚点和格式识别参考。完整业务参考见[业务流总册](KB/VDI_Business_flow/vdi-kbs-business-flows.md)。

VDI 日志分析由 DSH 结合当前工单材料与 skill 文档完成：按[专项路由](KB/routing/problem-skill-map.md#dsh-专项入口)选择技能，用 `rule_read` 读取 `skills/<技能名>/SKILL.md` 及其引用文档，再用 `support_search` / `support_read` 回读现场证据。规则包只保留 Markdown 与只读参考资料，不包含或执行 Python/Shell 脚本。

## 按组件盘点

先按故障阶段选组件，用 `support_bundle_map(directory=...)` 读取当前工单的对应目录。用 `instance_directory` 选实例，再按实际文件名缩小范围。`inventory_complete=false` 时按返回的游标接续。表中的文件是候选，实际路径以盘点为准。

| 工单内目录 | 实例线索 | 常用日志或关联字段 |
|---|---|---|
| `vdi/客户端日志/` | `<端前缀>_<IP>-<用户名>-<计算机名>_<终端SN>/`，端前缀为 `windows`、`linux`、`mac`、`debian-client`、`android-client`、`tci-client`、`iphone`、`aphone` | 在对应实例的原始子目录内找日志，如 Windows 的 `vdi-Logs/` 或 `clientbefore556/`、Linux 的 `client_log/`、Debian 的 `var/log/`。Android 瘦终端再用系统信息区分 Android4/Android8。 |
| `vdi/虚拟机OS日志/` | `windows_<VMID>_<IP>-<用户名>-<计算机名>/`、`linux_<VMID>_<IP>-<用户名>-<计算机名>/` | Windows 的 `vdi-Logs/`、`Windows-Logs/`、`Windows-dump/` 等，Linux 的 `usr/`、`agent_log/`、`client_log/` 等。资源 ID 与 VMID 需从工单原文建立映射。 |
| `vdi/VDC日志/` | `vdc_<IP>` | 版本、认证事务、资源 ID、VMID、平台任务、`sf/log/` 与节点日志。 |
| `vdi/SBC服务器日志/` | `sbc_<IP>-...` | 对照 SBC1/SBC2 进程和同会话端日志。 |
| `vdi/PC纳管服务器日志/` | `pc_<IP>-...` | 工作站 Agent、管理链路与端侧会话日志。 |
| `vdi/IOM日志/`、`vdi/aspace日志/` | `iom_<IP>`、`aspace_<IP>` | IOM 容器组件日志、aSpace 服务日志及请求 ID。 |
| `vdi/Other日志/` | 外部 AD/LDAP/RADIUS、独立抓包、转储或未归类材料 | 按请求时间、账号标识或事务 ID 与 VDC 所见关联。 |

客户端和 Guest 都可能使用 `windows_` 或 `linux_` 前缀，按所属组件区分。实例名称的用户名、计算机名以及 SN 中可能包含分隔符，保留原始目录名，关键身份通过内容核验。HCI 侧继续按[底座核查](../VDI_HCI_CHECK.md)中的对象与时窗定位 `hci/sp_<节点IP>/sf/log/<日期>/`、控制面、任务及 Guest 资料。

旧 Guest 目录缺 VMID 时从已核对的材料补齐；`PC纳管服务器`、`Other` 仅作为已有材料的读取别名，回读继续使用盘点返回的原始相对路径。

## 按格式读取

| 盘点提示 | 下一步 |
|---|---|
| 普通文本或 `material_format=unknown` | 先定位故障时窗，使用 `support_search` 定向查找，再用 `support_read` 回读。格式未知时结合文件内容判断。 |
| `archive` | 通过归档工具盘点、搜索和回读支持的 tar 成员。嵌套 ZIP、无法读取的采集容器或角色不明的原始包，标注未展开并请上传解包后的组件材料。 |
| `encrypted_vdi_log` | 文件头与上游 VDI 5.9.8+ 部分终端/Guest 日志的加密标记吻合。标注当前不可解码，补可回读明文或同窗替代证据。解码需经批准的专用工具与独立输出目录，原件保留。 |
| `windows_trace`（`trace_format=evtx`） | 用 `support_evtx_analyze` 按时间、Event ID、级别、Provider、Channel 或关键字筛选，核对返回的事件、统计与覆盖状态。 |
| `windows_trace`（`trace_format=etl`） | 用 `support_etl_analyze` 按时间窗或 `max_chunks` 读取 CPU、内存、磁盘、进程、模块与 ETW 摘要，保留覆盖限制。 |
| `procmon_xml` | 用 `support_procmon_analyze` 先做全局摘要，再按进程、PID、操作、结果、失败事件、关键字或时段筛选代表性事件。 |
| `utf16` | 用受控文本工具按 UTF-16 读取，保留源编码与解码损失。 |
| `packet_capture`、`windows_dump` | 按需调用 `support_packet_analyze` 或 `support_dump_analyze`，核对帧、分析覆盖、符号与来源。 |

二进制格式由 DSH 的受控离线解析工具读取，规则包本身仍只含 Markdown，不执行本地脚本。零字节、加密、格式不支持和覆盖不足分别记录；解析返回 `partial` 时保留 `limitations`、已扫描范围和截断状态。缺少原文时保留未知，输出能改变判断的最小补采项。上传入口接收已经整理为 `vdi/` 的外层归档；原始组件包的二次归类属于资料准备环节。
