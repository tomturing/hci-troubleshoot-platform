# HCI 超融合日志知识入口

本目录保存跨案件复用的产品日志知识，不记录某个支持包的主机、IP、集群名称、采集时间、文件数量或实际时间范围。诊断时先用本页选择资料类型，再在当前 `Q...` 日志包中确认真实路径。

## 路径模型

- `<CASE_ROOT>`：当前案件目录，例如某个 `Q...` 目录。
- `<HCI_ROOT>`：HCI 收集资料根目录。ticket-sync 当前发布到 `<CASE_ROOT>/hci`；升级前平铺目录等于 `<CASE_ROOT>`。
- `<NODE_BUNDLE>`：`sp_<节点IP>` 节点解压目录；一个案件可以包含一个或多个节点目录。
- `<NODE_ROOT>`：`<HCI_ROOT>/<NODE_BUNDLE>`。
- `<DAY>`：日志采用日期目录时的日号，只能根据故障时间和实际目录确定。
- `<YYYYMMDD>`、`<YYYY-MM-DD>`：日志或归档中的日期占位符。
- `<VMID>`、`<UPID>`、`<TRACE_ID>`：从用户信息、告警或日志中提取的关联标识，禁止凭空生成。

本文档中的路径默认相对于 `<NODE_ROOT>`。支持包根部的 `_members`、`collect_record.txt`、`log_list.json` 等采集元数据相对于 `<HCI_ROOT>`。ticket-sync 发布的 `.sync-meta.json` 位于 `<CASE_ROOT>`。不同版本和采集方式可能使用不同路径布局，实际文件优先于知识说明。[采集专项与解包目录](COLLECTION_MODULES.md)说明当前入口、旧版兼容和模块覆盖。

## 使用顺序

1. 确认当前 `<CASE_ROOT>` 与 `<HCI_ROOT>`，识别所有 `<NODE_BUNDLE>`，不要预设只有一个节点。
2. 取得或缩小故障时间、告警内容和对象；先用包内信息消歧，仅当剩余歧义会改变结论或处置时请用户选择。
3. 打开 [故障域路由](ROUTES.md)，选择一个主故障域，沿已验证的对象关联按需进入其他领域。
   需要按业务阶段定位断点时先看[HCI 业务链路](BUSINESS_FLOWS.md)。
4. 用 [组件索引](COMPONENTS.md) 和 [日志参考目录](LOG_CATALOG.md) 将逻辑资料映射到当前包的实际路径。
5. 用 [时间规则](TIME_RANGES.md) 检查覆盖范围，用 [采集完整性](COLLECTION_GAPS.md) 判断缺失是否由采集造成。
6. 只读取命中的文件和时间窗口；结论必须回到实际日志证据。

## 快速路由

| 故障现象 | 首查资料 | 关联资料 |
|---|---|---|
| 界面告警、报错、弹窗 | `log_new.db` 的告警表或告警处理日志 | OpenAPI、Web、对应业务组件；见 [ALERTS.md](ALERTS.md) |
| VM 启停、状态、卡死 | VM 状态/配置、vm-manager | 控制链、QEMU、volume、VN |
| 导入/还原后启动失败 | 导入任务、源文件线索、VM 配置 | 平台架构、版本、随包固件；见 [IMPORT_RESTORE.md](IMPORT_RESTORE.md) |
| 迁移、HA、DRS、调度 | HA、scheduler、DRS、任务记录 | vm-manager、集群、资源状态 |
| 存储、磁盘、卷、多路径 | storage 配置、volume/vmdisk | VM 配置、multipath、kernel |
| 卡慢盘、VS 时延告警、踢盘/自动恢复、I/O 超时、虚拟机 I/O 卡顿 | [hci-disk-health-analyzer 卡慢盘模式](skills/hci-disk-health-analyzer/SKILL.md) | VS 磁盘配置/状态、VS 检测日志、kernel、QEMU、iostat/blackbox、RAID 日志；见 [slow-disk-rules.md](skills/hci-disk-health-analyzer/references/slow-disk-rules.md) |
| 磁盘寿命、SSD 磨损、坏道增长、SMART/RAID 返修风险、SSD/RAID 固件风险 | [hci-disk-health-analyzer 寿命与返修模式](skills/hci-disk-health-analyzer/SKILL.md) | SMART 与历史快照、NVMe smart-log、RAID PD/介质错误、固件对照；见 [lifespan-and-repair-rules.md](skills/hci-disk-health-analyzer/references/lifespan-and-repair-rules.md) 与 [firmware-compatibility.md](skills/hci-disk-health-analyzer/references/firmware-compatibility.md) |
| 管理网、业务网、SDN | 网络配置、VN/SDN | dataplane、networkd、网络黑盒 |
| 集群、仲裁、同步、数据库 | 成员/主节点信息、pmxcfs/cfgdbd | ZooKeeper、MySQL、corosync |
| 容器、Kubelet、API、页面 | kubelet/containerd、OpenAPI/Web | host-agentd、运行时配置 |
| CPU、内存、PCI、GPU、IPMI、MCE | 命令快照、MCE、kernel | kdump、驱动和硬件告警 |
| 性能、负载、历史回溯 | 故障窗口的 blackbox、业务时间序列 | uptime 采集快照、kernel、业务基线；见 [PERFORMANCE.md](PERFORMANCE.md) |
| 备份、快照、归档 | task、backup 配置 | vm-manager、QEMU、volume |
| 采集完整性 | 采集记录和当前包实际目录 | 压缩归档、替代证据 |

## 文档职责

- [ROUTES.md](ROUTES.md)：故障现象到首查资料、关联资料和检索参数。
- [BUSINESS_FLOWS.md](BUSINESS_FLOWS.md)：VM、HA、存储、网络、备份和管理面的业务阶段与排查断点。
- [COMPONENTS.md](COMPONENTS.md)：组件职责、路径变体、关联标识和上下游。
- [LOG_CATALOG.md](LOG_CATALOG.md)：按目录和文件类型说明内容、格式和读取方法。
- [ALERTS.md](ALERTS.md)：告警候选消歧和告警链路验证。
- [TIME_RANGES.md](TIME_RANGES.md)：动态判断时间范围、轮转、归档和时区。
- [COLLECTION_GAPS.md](COLLECTION_GAPS.md)：判断缺失、空文件和采集失败。
- [COLLECTION_MODULES.md](COLLECTION_MODULES.md)：`log_collect -m` 专项、目录布局、解压合并和采集覆盖。
- [SENSITIVE_DATA.md](SENSITIVE_DATA.md)：敏感路径和脱敏要求。
- [BACKUP.md](BACKUP.md)：备份、快照、合并、清理和恢复点问题的定向日志导航与竞争解释。
- [STORAGE.md](STORAGE.md)：卷、磁盘、多路径、容量和文件系统问题的定向导航。
- [NETWORK.md](NETWORK.md)：管理网、业务网、聚合口和数据面问题的定向导航。
- [DISK.md](DISK.md)：物理盘、慢盘、SMART、RAID 与链路问题的定向导航。
- [hci-disk-health-analyzer](skills/hci-disk-health-analyzer/SKILL.md)：基于原 diskchecker/get_log_info 与固件/Sense 表的纯 Markdown 专项 skill，按卡慢盘或磁盘寿命模式读取，并通过 references 提供详细阈值与证据地图。
- [VM.md](VM.md)：虚拟机启停、配置、QEMU、迁移和状态问题的定向导航。
- [PERFORMANCE.md](PERFORMANCE.md)：采样窗口、计量口径、性能前提、竞争解释和对照。
- [IMPORT_RESTORE.md](IMPORT_RESTORE.md)：导入/还原来源、架构、版本及固件兼容性鉴别。

## 强制约束

1. 知识中的路径是候选路径，不证明当前包中一定存在。
2. 禁止无目的遍历所有日志；事件查询限定节点、对象、时间和关键词，配置、schema 和身份映射按其实际语义限定范围。
3. SQLite、SQL、`.gz`、`.tar.gz`、`.tar.zst` 和大日志不得整份载入上下文。
4. 未找到记录不等于事件未发生，必须先检查节点、时间覆盖、轮转和采集状态。
5. 按证据是否直接支持关键因果及能否区分竞争解释判断充分性，不按文件数量判断；同源复制和汇总不是独立印证。
6. 路径说明的可信度分为：产品规则、跨包样本、单包样本、路径推断；后两者只用于导航。


