---
name: vdc-cluster-analyzer
description: >
  深信服 VDI「vdc-cluster」业务专项排障分析器。

  新 VDC 节点加入集群 → 与分发器做整体数据校验与同步 → 真实服务器 Clusterd 定期对本节点配置数据整体校验并上报文件 md5 与分发器比对 → 分发器多次比较发现不一致则找出差异文件整体同步 → 心跳维持节点在线 → 分发器按权重做负载分发。

  **典型症状**：真实服务器长时间处于数据校验中；告警日志提示节点退出、新节点加入集群；真实服务器 VDI 服务异常；真实服务器加入集群页面一直显示正在加载；真实服务器和分发器负载不均衡。
  **排查链路**（4 段，逐段比对锚点、定位最后正常节点）：版本与硬件门槛 → 数据校验与同步 → 心跳与线程 → 角色与负载。
  **可定位的根因范围**（12 条候选，示例）：各节点 appversion 不一致；网卡数量不符合版本要求；真实服务器开启 acenter 后加入集群；分发器与真实服务器 sysconf.conf 换行符不一致。
  **首要易误判**：把「长时间数据校验中」当同步进程卡死。
  用于：现象命中上述症状时，按业务链路逐段比对平台侧日志锚点，定位最后一个确认正常的
  节点，用 `dsh/offline-tools/vdi/skills/vdc-cluster-analyzer/scripts/analyze.py` 对 12 条候选根因给出 verified/degraded 结论（每条结论附
  日志原文或 KBS 案例号）。

  业务面：VDC 平台侧（与终端品牌/形态无关）。以日志与 KBS 历史案例为依据，无依据的现象只列为待验证假设。
---

# vdc-cluster-analyzer

> **运行模式：自动**。本 SKILL 由排障流水线自动调用，**不做交互式提问**。
> 上下文（终端类型、日志路径、问题时间）全部来自 `--context` 传入的上下文
> 文件；信息不足时在报告中标注缺失项并给出需补采集的日志，而不是向用户发问。

## 1. 适用 / 不适用

**适用**：

- 真实服务器长时间处于数据校验中
- 告警日志提示节点退出、新节点加入集群
- 真实服务器 VDI 服务异常
- 真实服务器加入集群页面一直显示正在加载
- 真实服务器和分发器负载不均衡
- 提示本节点被设为优先作为分发器但集群中已存在分发器
- VDC 集群数据不同步

**不适用**：

- 现象属于其它业务链：回业务流总册 §0 索引重新定位 SKILL。
- **本业务是 VDC 平台侧业务**：集群由「分发器 + 真实服务器」组成，数据与配置**在 VDC 节点之间单向校验同步**，**终端不参与集群的任何环节**。**在终端日志里找集群问题必然找不到**——证据在 VDC 的 `clusterd`、`ctrlmod.log`、黑匣子和 `appversion` 里。

支持端：VDC 平台侧（与终端品牌/形态无关）。

## 2. 业务链路

```
1) 新节点接入集群并与分发器建立通信（apache 集群监听/同步 8848 + 新版 Go 集群
   控制面 8850 / 管理面 8851 / 全量同步 8854）
2) 整体数据校验与同步（md5 比对 → 差异文件整体同步，全量同步 8854）
3) 真实服务器 Clusterd 定期做本节点配置数据整体校验
4) 上报文件 md5 与分发器比较（多次比较）
5) 心跳维持节点在线状态（线程池需有空闲线程）
6) 分发器按权重分发登录/会话请求
```

> **端口说明（排障前先判版本）**：**8848 当前版本仍在使用**——它是 **apache 集群监听/
> 同步端口**（`httpd.conf.temp` 的 `Listen 8848`、注释 "Work for clusterd sync"；
> `not_allow_port.xml` 标注 "apache集群监听端口"）；旧版 C++ clusterd 的同一 **8848** 也做
> UDP 组播心跳（`mutilCastPort=8848`）。因此**新旧版本都保留 8848，不能当废弃端口排除**。
> 新版 Go 集群（5.9.6+，`/root/linuxs/cluster`）另有同步端口（`pkg/consts/consts.go` /
> `not_allow_port.xml`）：控制面 ClusterController **8850**、管理面 ClusterManager **8851**、
> 节点 Agent **8852**、FullSync **8854**、Rsync **8855**。集群通信是 "**8848（apache 集群
> 监听）与 8850-8855（Go 集群管理/同步）并存**"，排查时两者都验。

**定位法**：沿链路自上而下，找到**最后一个在日志中有成功证据的节点**，其下一个
节点所在平台即为首要排查对象。跨平台的链路，断点通常落在日志“最后一次出现”的
那个节点之后。

## 3. 工作流（自动执行，顺序不可跳）

1. **读总览**：`references/vdc-cluster-knowledge.md`（链路 + 平台组件差异对照 + 常见误判）。
   总览中的「链路定位法」是后续定位最后正常节点的依据，本步仍为必读。
2. **跑脚本（脚本先行）**：对全部候选执行一次，得到 `verified` / `degraded` 结论：

```bash
python3 dsh/offline-tools/vdi/skills/vdc-cluster-analyzer/scripts/analyze.py --context <ctx.md> --terminal-type <端> --cause-id all
```

   **本步先行**：脚本输出就是后续步骤的分流依据（`verified`/`degraded` 决定
   读哪些文档、读 cause-catalog 的哪一节）；不要在跑脚本前通读 cause-catalog
   或端文档。
3. **校验历史案例**：检索 `KB/cases/` 与 `KB/lessons/` 下的本业务历史案例与经验
   （Pattern 层，按 issue 编号）。**未提供源码时，只允许基于日志与 KBS 案例下结论，
   不得凭想象推断代码行为。**
   命中高相似案例（oracle §3.8 五维评估 ≥70%）时，把案例根因映射到 §7 候选
   根因编号，第 2 步脚本已对全部候选完成验证，把该编号候选的验证结果作为优先核对对象（degraded 时补日志后 `--cause-id <n>` 重跑优先复核），并把案例的解决
   方案作为推荐操作主线——验证不通过仍以日志证据为准（§3.9 优先级）。
4. **按需读候选根因**：`references/vdc-cluster-cause-catalog.md` **不预读全文**——按第 2 步结果节选：
   `verified=true` 候选读其 `### <编号>` 小节（操作流程表是推荐操作
   主线的来源）；`degraded` 项读其小节核对日志锚点与所需日志（补采集
   的依据）；`verified=false` 但日志有可疑迹象的候选，读小节复核锚点
   后再维持排除。
5. **按需读平台组件文档**：`references/vdc-console.md` **不预读**——仅当 degraded 项需按「排障
   步骤」补采集时读；该文档含平台组件实现、进程/日志、关键日志、错误日志、历史案例、排障步骤。
6. **按需读服务端**：若链路涉及 VDC/云主机，读 §5 表中对应 `server-*.md`，核对 VDC
   侧配置与该业务 servlet 的行为。
   仅当第 2 步 verified/degraded 候选涉及服务端侧（VDC/云主机）时读；候选
   全部落在端侧时跳过本步。7. **补采集**：`degraded` 项按 `missing_log_kinds` 列为待补日志；补到后按
   `--cause-id` 重跑，未补到不得把它当“已排除”。
8. **未命中托底**：全部候选无一条 `verified=true` 时，输出里的 `no_match` 块
    （见输出契约节）就是本步结论：把 `excluded` / `insufficient` 逐条复述进
    报告，把 `pending_confirmations`（skill 级待确认项，见 `dsh/offline-tools/vdi/skills/vdc-cluster-analyzer/scripts/analyze.py`
    的 `PENDING_CHECKS`）与 `missing_log_kinds` 合并列为**待确认项**，把
    `next_user_actions` 作为**下一步需要用户执行的操作**原样给出；不得在这时
    臆断某个候选为真。
9. **出结论**（见 §6 严谨性要求）。
## 4. 业务面与知识文档

| 业务面 | 知识文档 |
|---|---|
| >= 5.6.0（HCI） | `references/vdc-console.md` |
| < 5.6.0（VMP） | `references/vdc-console-less-560.md` |

**本业务是 VDC 平台侧业务，与终端品牌/形态无关**：终端只负责用浏览器打开控制台并发请求，**不做任何业务判定**。排障证据全在 VDC 侧（Web 层、`cloudmgrd`/`vmapid` 等）。

## 5. 服务端知识文档

| 服务 | 文档 |
|---|---|
| （无） | （无） |

## 6. 严谨性要求（强制）

- **任何结论必须有依据**：日志原文（`evidence[].hit_line`）或 KBS 案例号，二者
  至少其一。无依据的现象只能列为“待验证假设”。
- **`degraded` ≠ 排除**：日志缺失时 `verified=null`，只能说明“无法判断”。
- **`unsupported_terminal` ≠ 故障**：本业务无终端维度，脚本不会返回该状态。
- **定位到根因**：必须给出解决方案（含验证方法）。
- **未定位到根因**：给出基于现有日志与模型能力的排障思路（下一步采集什么、如何
  缩小范围），不得编造根因。
- **不做交互提问**：缺少的信息写进报告“缺失项”，由报告统一呈现。

## 7. 候选根因清单（与 analyze.py 的 CAUSES 及 cause-catalog 一一对应）

| ID | 阶段 | 候选根因 | 依赖日志 |
|---|---|---|---|
| 01 | 阶段一：版本与硬件门槛 | 各节点 appversion 不一致 | vdc_log |
| 02 | 阶段一：版本与硬件门槛 | 网卡数量不符合版本要求（591 ≥2 / 591R1 一致 / 591R2+ ≥4） | vdc_log |
| 03 | 阶段二：数据校验与同步 | 真实服务器开启 acenter 后加入集群，导致长时间数据校验 | vdc_log |
| 04 | 阶段二：数据校验与同步 | 分发器与真实服务器 sysconf.conf 换行符不一致 | vdc_log |
| 05 | 阶段二：数据校验与同步 | 集群通信/同步通道不通（8848 apache 集群监听 + Go 管理面 8851 / 同步 8854 未互通），校验无法完成 | vdc_log |
| 06 | 阶段二：数据校验与同步 | 子网掩码配置不一致导致校验不收敛 | vdc_log |
| 07 | 阶段三：心跳与线程 | 分发器与真实服务器心跳超时 | vdc_log |
| 08 | 阶段三：心跳与线程 | 真实服务器集群线程被打满，无空闲线程处理心跳 | vdc_log |
| 09 | 阶段三：心跳与线程 | 真实服务器连续 10 分钟处于数据校验状态被判离线 | vdc_log |
| 10 | 阶段四：角色与负载 | 分发器重启导致「优先作为分发器但已存在分发器」告警 | vdc_log |
| 11 | 阶段四：角色与负载 | maxrecord.ini 只在分发器修改，真实服务器未同步导致 VDI 服务异常 | vdc_log |
| 12 | 阶段四：角色与负载 | 负载不均衡（判定：真实服务器 IP 与分发器 IP 都能登录即正常） | vdc_log |


## 8. 参考

- 《VDC 集群类问题排障指南》（2024.08.14）Chapter 1 原理 / Chapter 2 排查 / Chapter 3 案例
- 新版 Go 集群服务：`journalctl -f -u cluster-server`（控制面）`-u cluster-agent`（节点）
  `-u cluster-fullsync`（全量同步）`-u cluster-rsync`（文件同步）（5.9.6+；旧版为
  `sangfor-clusterd.service`，无 `sangfor-cluster` 这个 unit）
- 集群日志：`/sf/log/clusterd/clusterd.log`（Go 版集群控制日志；旧版 C++ 另在
  `/etc/runtime/clusterd/log/ctrlmod.log`）
- `/sf/log/blackbox/<日期>/cluster_node`（黑匣子：节点 STATE/HEARTBEAT/ALIVE，判断节点掉线/心跳陈旧。**注意：该文件是所在节点的本地视图**——真实服务器导出的 `cluster_node` 里本节点总自报 alive；判「谁下线」要读分发器节点的 `cluster_node`）
- `/sf/log/blackbox/<日期>/cluster`（黑匣子：IPVS 快照，看真实服务器权重与活跃连接数分布）
- `ipvsadm -L`（分发器与真实服务器上的节点权重）

## 9. 转交出口（本业务查不出来时去哪）

| 转到 | 什么情况下转 | 转过去查什么 |
|---|---|---|
| `vdc-addomain-analyzer` | 集群正常但**域用户认证**失败 | AD/LDAP 连接与命中条件 |
| `vdc-vmcreate-analyzer` | 集群正常但**派生/导入虚拟机**卡住 | 创建流水线与模板 |
| arch-analyzer（平台侧健康分析） | **平台整体资源**告警导致集群不稳 | CPU/内存/存储/中间件健康度 |

## 10. 输出契约

`status=ok`：逐条 `verified=true|false`；`status=degraded`：对应条
`verified=null` + `degraded_reason=log_not_found` + `missing_log_kinds`。
本业务无终端维度，不会返回 `unsupported_terminal`。
脚本退出码：`0` 正常（含 degraded），`2` 致命（context 缺失 / 端口或 cause 非法）。

**`no_match` 托底块**：所有候选均无 `verified=true` 时自动附加，五个字段——
`excluded`（被日志证据排除的候选及首条证据行）、`insufficient`（证据不足的
degraded 项）、`missing_log_kinds`（缺失日志类型及其 context 字段）、
`pending_confirmations`（本 skill 级待确认项，见 `dsh/offline-tools/vdi/skills/vdc-cluster-analyzer/scripts/analyze.py` 的
`PENDING_CHECKS`）、`next_user_actions`（下一步需要用户执行的操作）。
工作流「未命中托底」步的结论以此块为准。
