---
name: vdi-vdesk-diskmap-analyzer
description: >
  深信服 VDI「vdesk-diskmap」业务专项排障分析器。

  终端 SangforCSClient 按策略选盘 → RVLSession disk 通道（DiskChannel）→ qemu spice-server → 虚拟机 SRAPDiskService 暴露为网络盘 → SRAPDiskNP 注册 ProviderOrder → SRAPDiskDrv minifilter 过滤 IO 回传终端。

  **典型症状**：虚拟机网络位置里看不到映射盘；映射盘能看到但打不开；映射盘能打开但读写报错；U 盘映射不进虚拟机；映射盘时有时无，重登后恢复。
  **排查链路**（4 段，逐段比对锚点、定位最后正常节点）：终端选盘（策略层） → 通道建立 → 服务端三层（`SRAPDiskService` / `SRAPDiskNP` / `SRAPDiskDrv`） → IO 回传。
  **可定位的根因范围**（29 条候选，示例）：SRAPDiskService 没起；SRAPDiskNP 未注册；SRAPDiskDrv 未加载 / 被杀软拦截；WaitLocalMapDiskFin 超时。
  **首要易误判**：不按现象定层就翻驱动日志。
  用于：现象命中上述症状时，按业务链路逐段比对分端日志锚点，定位最后一个确认正常的
  节点，按本 SKILL 的日志锚点逐条核对 29 条候选根因，结论须附
  日志原文或 KBS 案例号。

  覆盖支持端 windows。以日志与 KBS 历史案例为依据，无依据的现象只列为待验证假设。
---

# vdi-vdesk-diskmap-analyzer

> **使用方式：DSH 分析指引**。本 SKILL 由 DSH 在诊断过程中按需读取，不执行 Python 分析脚本。
> 分析对象、日志路径和故障时窗来自当前工单绑定材料与对话上下文；信息不足时在报告中标注缺失项并给出需补采集的日志。

## 1. 适用 / 不适用


**适用**：

- 虚拟机网络位置里看不到映射盘
- 映射盘能看到但打不开
- 映射盘能打开但读写报错
- U 盘映射不进虚拟机
- 映射盘时有时无，重登后恢复
- 映射盘盘符冲突

**不适用**：

- 现象属于其它业务链：回业务流总册 §0 索引重新定位 SKILL。
- 本端不在磁盘映射支持面（业务矩阵 §0 #35 **仅 windows**）：**mac/linux/android4/android8/debian 没有 `SRAPDiskService`/`SRAPDiskNP`/`SRAPDiskDrv` 实现**。现象不是「磁盘映射故障」，而是「本端不提供该能力」。**其它端若有文件互传需求，应改用 U 盘等存储设备经 USB 映射（§5.6）**。

支持端：windows。

## 2. 业务链路

```
1) 终端 SangforCSClient 按策略选择可映射的本地盘
2) 终端 RVLSession 建立 disk 通道（DiskChannel）
3) qemu spice-server 经 virtio-serial 转发
4) 虚拟机 SRAPDiskService 接收并暴露为网络盘
5) 虚拟机 SRAPDiskNP 注册网络提供者（ProviderOrder 含 SRAPDiskSvr）
6) 虚拟机 SRAPDiskDrv minifilter 接管文件 IO 回传终端
```

**定位法**：沿链路自上而下，找到**最后一个在日志中有成功证据的节点**，其下一个
节点所在平台即为首要排查对象。跨平台的链路，断点通常落在日志“最后一次出现”的
那个节点之后。

## 3. 工作流（自动执行，顺序不可跳）

1. **读总览**：`references/vdesk-diskmap-knowledge.md`（链路 + 各端差异对照 + 常见误判）。
   总览中的「链路定位法」是后续定位最后正常节点的依据，本步仍为必读。
2. **按候选清单核对证据**：按本 SKILL 的链路、§7 候选根因和对应 cause-catalog 的日志锚点，在当前工单日志中定向检索并回读原文，逐条记录“有支持证据 / 被反证排除 / 证据不足”。DSH 不执行 Python 分析脚本，不以脚本输出作为结论。
3. **校验历史案例**：检索 `KB/cases/` 与 `KB/lessons/` 下的本业务历史案例与经验
   （Pattern 层，按 issue 编号）。**未提供源码时，只允许基于日志与 KBS 案例下结论，
   不得凭想象推断代码行为。**
   命中高相似案例（oracle §3.8 五维评估 ≥70%）时，把案例根因映射到 §7 候选
   根因编号，第 2 步已按候选清单核对证据，把该编号候选作为优先核对对象；证据不足时补日志后再确认，并把案例的解决
   方案作为推荐操作主线——验证不通过仍以日志证据为准（§3.9 优先级）。
4. **按需读候选根因**：`references/vdesk-diskmap-cause-catalog.md` **不预读全文**——按第 2 步的候选核对结果节选：
   有支持证据的候选读其 `### <编号>` 小节（操作流程表是推荐操作
   主线的来源）；证据不足的候选读其小节核对日志锚点与所需日志（补采集
   的依据）；未命中但日志有可疑迹象的候选，读小节复核锚点
   后再决定是否排除。
5. **按需读端文档**：依 `terminal_type` 只读对应端文档（见 §4 表），**不预读**
   ——仅当证据不足项需按「排障步骤」补采集时读；该文档
   含本端实现流程、进程/日志文件、关键日志、错误日志、历史案例、排障步骤。
6. **按需读服务端**：若链路涉及 VDC/云主机，读 §5 表中对应 `server-*.md`，核对 VDC
   侧配置与该业务 servlet 的行为。
   仅当候选涉及服务端侧（VDC/云主机）时读；候选
   全部落在端侧时跳过本步。
7. **补采集**：证据不足或日志缺失的候选按缺失日志类型列为待补项；补到后重新核对，未补到不得当“已排除”。
8. **未命中托底**：全部候选均无支持证据时，逐条列出被反证排除的候选、证据不足的候选、缺失日志类型、待确认项，并给出下一步需要用户执行的操作；不得在这时臆断某个候选为真。
9. **出结论**（见 §6 严谨性要求）。
## 4. 支持端与端知识文档

| 终端 | 端知识文档 |
|---|---|
| Windows 客户端 (`windows`) | `references/client-vdesk-diskmap-windows.md` |

读端文档时确认 `terminal_type` 与表中 `(id)` 一致；不在表内的端，不适用本业务，应换端或换业务核对。

## 5. 服务端知识文档

| 服务 | 文档 |
|---|---|
| 虚拟机磁盘映射服务端（`SRAPDiskService` / `SRAPDiskNP` / `SRAPDiskDrv`） | `references/agent-vdesk-diskmap-windows.md` |
| VDC 磁盘映射策略控制面 | `references/server-vdesk-diskmap-vdc.md` |

## 5.1 速查卡（错误码 / 日志关键字 / 决策树）

| 用途 | 文档 |
|---|---|
| 错误码速查、日志关键字速查、故障决策树、红线规则、典型场景实证 | `references/srap-reference-cards.md` |

> 定位时先按现象定层（终端策略层 / 通道层 / 服务端三层 / IO 回传），再查速查卡的对应汇总表；
> 逐条候选根因的锚点与处置见 `vdesk-diskmap-cause-catalog.md`（与 candidate cause-catalog 一一对应）。
> 两者互补不重复。

## 6. 严谨性要求（强制）

- **任何结论必须有依据**：可回读的日志原文（含来源路径与行号）或 KBS 案例号，二者
  至少其一。无依据的现象只能列为“待验证假设”。
- **日志缺失 ≠ 排除**：缺失或未命中时只能说明“无法判断”。
- **端不支持 ≠ 故障**：说明该端不实现此业务，应换端或换业务核对。
- **定位到根因**：必须给出解决方案（含验证方法）。
- **未定位到根因**：给出基于现有日志与模型能力的排障思路（下一步采集什么、如何
  缩小范围），不得编造根因。
- **不做交互提问**：缺少的信息写进报告“缺失项”，由报告统一呈现。

## 7. 候选根因清单（与 candidate cause-catalog 一一对应）

| ID | 阶段 | 候选根因 | 依赖日志 |
|---|---|---|---|
| 01 | 阶段三：服务端三层 | SRAPDiskService 没起（完全无盘） | rcserver_log |
| 02 | 阶段三：服务端三层 | SRAPDiskNP 未注册（有盘但打不开） | rcserver_log |
| 03 | 阶段三：服务端三层 | SRAPDiskDrv 未加载 / 被杀软拦截（IO 报错） | rcserver_log |
| 04 | 阶段二：通道建立 | WaitLocalMapDiskFin 超时（挂载未完成） | client_log |
| 05 | 阶段一：终端选盘 | 终端策略未允许选盘（虚拟机侧正常但无盘） | client_log, vdc_log |
| 06 | 阶段三：服务端三层 | 18 项条件校验任一不过 | rcserver_log, client_log |
| 07 | 阶段四：IO 回传 | IOCTL_MRX_NETDISK_* 调用失败 | rcserver_log |
| 08 | 误判与相邻业务 | 用 USB 白名单解决 U 盘映射（应走磁盘重定向） | client_log, vdc_log |
| 09 | 误判与相邻业务 | 把三层现象混为一套排查（无盘/打不开/IO 报错） | rcserver_log |
| 10 | 误判与相邻业务 | 在非 windows 端查磁盘映射（本端无该能力） | client_log |
| 11 | Phase 1 客户端策略 | diskmapconf=2 策略禁用磁盘映射 | rvlsession_log, client_log |
| 12 | Phase 1 客户端策略 | VDC 未下发 diskmapconf 策略（日志无 diskmapconf） | rvlsession_log, client_log |
| 13 | Phase 1 客户端策略 | diskmapconf=1 只读权限导致写操作失败 | rvlsession_log, client_log |
| 14 | Phase 2 动态通道 | 动态通道 sfssl_disk 初始化失败 | dvchost_log, rcserver_log |
| 15 | Phase 2 动态通道 | 动态通道写入失败 errcode=23（CRC/通道断开） | dvchost_log, rcserver_log |
| 16 | Phase 2 动态通道 | 动态通道读取失败 errcode=64（通道断开） | dvchost_log, rcserver_log |
| 17 | Phase 3 驱动初始化 | SRAPDiskDrv 驱动未加载（open disk driver failed） | dvchost_log, rcserver_log, system_log |
| 18 | Phase 3 驱动初始化 | IOCTL_MRX_NETDISK_START 启动驱动失败 | dvchost_log, rcserver_log, system_log |
| 19 | Phase 3 驱动初始化 | 驱动 RDBSS 注册失败（RxRegisterMinirdr failed） | system_log, dvchost_log, rcserver_log |
| 20 | Phase 4 磁盘挂载 | AddSingleFolderMap net use 失败 | dvchost_log, rcserver_log |
| 21 | Phase 4 磁盘挂载 | ZwCreateFile failed 0xC00000CC（网络路径不存在） | system_log, dvchost_log, rcserver_log |
| 22 | Phase 4 磁盘挂载 | ZwCreateFile failed 0xC0000034（对象名未找到） | system_log, dvchost_log, rcserver_log |
| 23 | 运行时级联 | PostMessage 1816 配额不足 → DiskProxy 停止 → errcode 64 级联 ⚠️ 最典型 | dvchost_log, rcserver_log, system_log |
| 24 | 运行时环境 | 错误码 5 访问拒绝（DACL/权限/安全软件） | dvchost_log, rcserver_log, system_log |
| 25 | 运行时环境 | ProviderOrder / HwOrder 注册表缺失 SRAPDiskSvr | system_log, dvchost_log, rcserver_log |
| 26 | 运行时环境 | 第三方安全软件拦截 NP 组件加载 | system_log, dvchost_log, rcserver_log |
| 27 | 运行时已知缺陷 | 文件夹存档属性导致复制失败（591R1 前版本） | rvlsession_log, client_log, dvchost_log |
| 28 | 运行时性能 | VDC 磁盘映射速度限速 / 网络传输瓶颈 | dvchost_log, rcserver_log, vdc_log |
| 29 | 文件系统与写入（Linux U 盘） | Linux 虚拟机 U 盘默认只读/无法写入、Win7 NTFS 卡「正在计算中」、文件系统损坏——`vdi_conf.ini linux_usb_filesys`、安全弹出、`dosfsck`/`ntfsfix` | client_log, rcserver_log, system_log |


## 8. 参考

- 业务流总册 vdi-kbs-business-flows.md §5.10（`SRAPDiskService` / 18 项条件校验 / `WaitLocalMapDiskFin`）
- vdi-kbs-business-flows-windows.md §3.22（三层结构 + `ProviderOrder` 关键判定）
- vdi-kbs-business-flows-winAgent.md（虚拟机 `SRAPDiskService` / `SRAPDiskNP` / `SRAPDiskDrv`）

## 9. 转交出口（本业务查不出来时去哪）

本业务未声明转交出口。**若已按上方阶段走完仍无证据**，回到 ``KB/routing/problem-skill-map.md`` 按现象重新路由，**不要在本业务内凭直觉改配**。

## 10. 输出要求

不执行 Python 分析脚本。逐条给出候选结论和依据：

- **有支持证据**：写出当前工单内日志相对路径、原文行与对应候选编号。
- **被反证排除**：写出反证原文及排除理由。
- **证据不足**：写明缺失日志类型和最少补采项，不得称为“已排除”。
- 全部候选均无支持证据时，逐条列出已排除项、证据不足项、缺失日志与下一步需用户执行的操作；不得臆断某候选为真。
