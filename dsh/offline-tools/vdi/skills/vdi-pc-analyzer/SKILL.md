---
name: vdi-pc-analyzer
description: >
  深信服 VDI「PC 工作站」专项排障分析器（指南 122-125：抓图编码、输入法同步、音频播放录音、
  键盘鼠标输入；工单数为 0，按指南分层搭骨架）。

  PC 工作站（物理 PC 作为桌面资源）链路：**rcserver** 在工作站侧抓屏并编码 → 经显示通道回传终端解码显示 → 终端键鼠/输入法状态经 **inputs** 通道上送注入 → 音频 playback/record 走两条独立子通道；任一环异常即在本业务定位。

  **典型症状**：PC 工作站画面黑屏或抓图服务异常；PC 工作站画面花屏、模糊或编码异常；PC 工作站输入法状态不同步 / 中文无法输入；PC 工作站音频播放无声；PC 工作站音频录音（麦克风）异常。
  **排查链路**（5 段，逐段比对锚点、定位最后正常节点）：PC 工作站服务状态 → 抓图与编码 → 输入法同步 → 音频通道 → 键鼠输入。
  **可定位的根因范围**（6 条候选，示例）：抓图服务未运行导致黑屏；抓图/编码异常致花屏、模糊；输入法状态不同步 / 中文无法输入；音频播放无声。
  **首要易误判**：把抓图服务未运行当编码问题。
  用于：现象命中上述症状时，按业务链路逐段比对分端日志锚点，定位最后一个确认正常的
  节点，用 `scripts/analyze.py` 对 6 条候选根因给出 verified/degraded 结论（每条结论附
  日志原文或 KBS 案例号）。

  覆盖支持端 windows。以日志与 KBS 历史案例为依据，无依据的现象只列为待验证假设。
---

# vdi-pc-analyzer

> **运行模式：自动**。本 SKILL 由排障流水线自动调用，**不做交互式提问**。
> 上下文（终端类型、日志路径、问题时间）全部来自 `--context` 传入的上下文
> 文件；信息不足时在报告中标注缺失项并给出需补采集的日志，而不是向用户发问。

## 1. 适用 / 不适用

**适用**：

- PC 工作站画面黑屏或抓图服务异常
- PC 工作站画面花屏、模糊或编码异常
- PC 工作站输入法状态不同步 / 中文无法输入
- PC 工作站音频播放无声
- PC 工作站音频录音（麦克风）异常
- PC 工作站键鼠输入无响应或不同步

**不适用**：

- 现象属于其它业务链：回业务流总册 §0 索引重新定位 SKILL。
- **本业务针对 PC 工作站（物理 PC 桌面资源）**：抓图/编码/输入法/音频/键鼠都在工作站侧 rcserver 与终端会话之间。**纯 VDI 虚拟机**同类现象归 vdesk 系列；**系统 USB 键鼠映射**归 usbredir 类技能。

**本 SKILL 覆盖指南 122-125（PC 工作站抓图编码、输入法同步、音频、键鼠）**：工单数为 0，按指南分层搭骨架；先判分层再细化，结论标注为待验证假设。当前支持 Windows 客户端接入。

支持端：windows。

## 2. 业务链路

```
1) 终端向 PC 工作站发起会话，工作站 rcserver 建立显示/inputs/音频通道
2) rcserver 抓屏并编码（mjpeg/h264 等），经显示通道回传终端解码显示
3) 终端键鼠事件与输入法状态经 inputs 通道上送，工作站侧注入
4) 音频 playback 与 record 两条独立子通道收发
5) 系统 USB 键鼠映射走 usbredir，不属本业务
```

**定位法**：沿链路自上而下，找到**最后一个在日志中有成功证据的节点**，其下一个
节点所在平台即为首要排查对象。跨平台的链路，断点通常落在日志“最后一次出现”的
那个节点之后。

## 3. 工作流（自动执行，顺序不可跳）

1. **读总览**：`references/vdi-pc-knowledge.md`（链路 + 各端差异对照 + 常见误判）。
2. **按端读知识：依 `terminal_type` 只读对应端文档（见 §4 表）。**：该文档含本端
   实现流程、进程/日志文件、关键日志、错误日志、历史案例、排障步骤。
3. **读工作站侧**：PC 工作站抓图/编码/输入法/音频/键鼠都在 rcserver 与终端会话之间，**无独立
   server 分册**；把 `references/client-vdi-pc-windows.md` 的进程/日志段与工作站 rcserver 日志
   对照，先按 §2 分层留结论再细化。
4. **读候选根因**：`references/vdi-pc-cause-catalog.md`，核对每条候选的日志锚点
   与所需日志。
5. **校验历史案例**：检索 `KB/cases/` 与 `KB/lessons/` 下的本业务历史案例与经验
   （Pattern 层，按 issue 编号）。**未提供源码时，只允许基于日志与 KBS 案例下结论，
   不得凭想象推断代码行为。**6. **跑脚本**：对全部候选执行一次，得到 `verified` / `degraded` 结论：

```bash
python3 scripts/analyze.py --context <ctx.md> --terminal-type <端> --cause-id all
```

7. **补采集**：`degraded` 项按 `missing_log_kinds` 列为待补日志；补到后按
   `--cause-id` 重跑，未补到不得把它当“已排除”。
8. **出结论**（见 §6 严谨性要求）。

## 4. 支持端与端知识文档

| 终端 | 端知识文档 |
|---|---|
| Windows 客户端 (`windows`) | `references/client-vdi-pc-windows.md` |

读端文档时确认 `terminal_type` 与表中 `(id)` 一致；不在表内的端，脚本返回
`degraded_reason=unsupported_terminal`，**不得据此下结论**。

## 5. 服务端知识文档

| 服务 | 文档 |
|---|---|
| PC 工作站 rcserver | 端文档 `references/client-vdi-pc-windows.md` 的「相关进程 / 关键日志」（本业务无独立 server 分册） |

## 6. 严谨性要求（强制）

- **任何结论必须有依据**：日志原文（`evidence[].hit_line`）或 KBS 案例号，二者
  至少其一。无依据的现象只能列为“待验证假设”。
- **`degraded` ≠ 排除**：日志缺失时 `verified=null`，只能说明“无法判断”。
- **`unsupported_terminal` ≠ 故障**：说明该端不实现此业务，应换端或换业务核对。
- **定位到根因**：必须给出解决方案（含验证方法）。
- **未定位到根因**：给出基于现有日志与模型能力的排障思路（下一步采集什么、如何
  缩小范围），不得编造根因。
- **不做交互提问**：缺少的信息写进报告“缺失项”，由报告统一呈现。

## 7. 候选根因清单（与 analyze.py 的 CAUSES 及 cause-catalog 一一对应）

| ID | 阶段 | 候选根因 | 依赖日志 |
|---|---|---|---|
| 01 | 阶段一：PC 工作站服务状态 | 抓图服务未运行导致黑屏（骨架） | rcserver_log, client_log |
| 02 | 阶段二：抓图与编码 | 抓图/编码异常致花屏、模糊（编码配置/版本差异，骨架） | rcserver_log, client_log |
| 03 | 阶段三：输入法同步 | 输入法状态不同步 / 中文无法输入（骨架） | client_log, rcserver_log |
| 04 | 阶段四：音频通道 | 音频播放无声（playback 子通道，骨架） | client_log, rcserver_log |
| 05 | 阶段四：音频通道 | 音频录音（麦克风）异常（record 子通道，骨架） | client_log, rcserver_log |
| 06 | 阶段五：键鼠输入 | 键鼠输入无响应或不同步（inputs 注入，骨架） | client_log, rcserver_log |


## 8. 参考

- 排障指南 docs/122-pc工作站-图像抓图&编码.md（0 例，骨架）
- 排障指南 docs/123-pc工作站-输入法同步.md（0 例，骨架）
- 排障指南 docs/124-pc工作站-音频播放、录音.md（0 例，骨架）
- 排障指南 docs/125-pc工作站-键盘&鼠标输入.md（0 例，骨架）
- PC 工作站侧 rcserver 日志与终端 client 日志（按会话/端落盘）
- inputs / display / playback / record 子通道（与 usbredir 并列）

## 9. 转交出口（本业务查不出来时去哪）

| 转到 | 什么情况下转 | 转过去查什么 |
|---|---|---|
| `vdi-vdesk-display-analyzer` | 抓图编码排除后，显示/分辨率/花屏仍异常 | 客户端显示链路 |
| `vdi-vdesk-input-analyzer` | 键鼠/输入法通道排除后，inputs 子通道与注入仍异常 | inputs 子通道与注入 |
| `vdi-vdesk-audio-analyzer` | 音频播放/录音排除后，会话音频编解码异常 | 会话音频通道 |
| `vdi-vdesk-usbredir-analyzer` | 为系统 USB 键鼠映射问题（非 PC 工作站键鼠） | 终端 USB 映射与 usbredir |
| `vdi-vdesk-slowvm-analyzer` | PC 工作站整体卡慢，疑资源压力 | PC 工作站与终端资源 |
| `vdi-log-analyzer` | 需要先确定 PC 工作站/终端日志位置与格式 | 按端加载日志知识 |

## 10. 输出契约

`status=ok`：逐条 `verified=true|false`；`status=degraded`：对应条
`verified=null` + `degraded_reason=log_not_found` + `missing_log_kinds`。
整体 `degraded_reason=unsupported_terminal` 表示该端不支持本业务。
脚本退出码：`0` 正常（含 degraded），`2` 致命（context 缺失 / 端口或 cause 非法）。