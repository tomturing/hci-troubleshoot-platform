# VDI 故障中的 HCI 底座核查

用户使用的云桌面虚机运行在 HCI 上。分析 VDI 虚拟桌面启动、连接、显示、卡慢和掉线时，主 Agent 在核对 VDI 业务阶段的同时，安排一次与目标虚机和故障窗对应的 HCI 定向检查。初始问题未提到 HCI 异常，也要把底座列为待鉴别方向。已知目标与材料时，两侧只读取证可以并行。

| VDI 现象 | HCI 侧最小核查 | 需要关联的对象 |
|---|---|---|
| 点击桌面后启动失败或长期等待 | VM 启动任务、故障时电源状态、宿主机 QEMU 与目标卷可达性 | VDC 资源 ID、VMID、UPID、故障时宿主机 |
| VM 在运行但连接失败、黑屏或掉线 | VM vNIC、宿主机终端通信口及相关网络事件；必要时查 HA/迁移 | 会话、VMID、vNIC、实际物理口、源/目标节点 |
| 桌面卡慢或批量异常 | 同窗宿主机 CPU/内存、卷 I/O、网络计数、重建或迁移任务，以及健康对象对照；出现磁盘 I/O 异常、VS 告警/踢盘或 QEMU I/O 超时时，按 [HCI 磁盘健康 skill](hci/skills/hci-disk-health-analyzer/SKILL.md) 卡慢盘模式核查 | VMID、宿主机、卷 ID、SDX 对应 SN、采样窗口 |
| aSpace、VDC 或 SBC 服务整体异常 | 先确认相关服务的实际部署形态。运行在 HCI 虚机上时，核对承载 VM 与宿主机状态 | 站点、服务实例、承载 VMID、故障时节点 |

先从 VDI 日志、资源配置或包目录建立 VMID 候选，再从 HCI 配置、任务与故障窗记录核对归属。HCI 侧没有材料或覆盖不足时，在报告中写明未覆盖的 VM、节点和时段。HCI 检查健康时，说明实际核查范围，再继续 VDI 会话、Guest 与客户端链路。发现 HCI 异常时，以同一虚机、时窗和作用机制核实它与用户现象的因果关系。物理 PC 纳管等不承载云桌面虚机的资源，按其实际依赖选择检查。

HCI 路由见[虚机](hci/VM.md)、[存储](hci/STORAGE.md)、[磁盘](hci/DISK.md)、[网络](hci/NETWORK.md)和[性能](hci/PERFORMANCE.md)。VDI 业务流见[总册](vdi/KB/VDI_Business_flow/vdi-kbs-business-flows.md)。桌面卡慢若与宿主机盘体或 RAID I/O 相关，先读 [hci-disk-health-analyzer](hci/skills/hci-disk-health-analyzer/SKILL.md)；磁盘寿命/磨损问题按同一 skill 的寿命模式并行判断，模型与证据都须对应目标 VM 承载节点、SN 和故障窗口。
