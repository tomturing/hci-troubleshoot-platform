# §7.13 vdi-pc — Windows 客户端（`windows`）端知识

## 一、本端实现流程

终端 Windows 客户端建链后与 PC 工作站 rcserver 建立 `display`/`inputs`/`playback`/`record` 子通道：**rcserver 抓屏并编码**（mjpeg/h264 等）经 display 回传终端解码显示；终端键鼠事件与**输入法状态**经 inputs 上送注入；**playback 与 record 是两条独立子通道**。**系统 USB 键鼠映射走 usbredir，不属本业务**。

```
windows client -> pc workstation rcserver: establish channels
  -> display: rcserver capture + encode(mjpeg/h264) -> client decode
  -> inputs: client key/mouse + input-method state -> workstation inject
  -> playback (independent) and record (independent) audio sub-channels
```



## 二、相关进程（名称 / 日志文件 / 职责）

| 进程 | 日志文件 | 职责 |
| --- | --- | --- |
| `rcserver` | rcserver 日志（会话目录） | **抓屏、编码、键鼠/输入法注入、音频收发** |
| `客户端` | client 日志（会话目录） | **显示解码、inputs 捕获与上送、音频收发** |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| rcserver 日志 | capture / encode | **抓图与编码是否正常** |
| client 日志 | display / inputs | **显示与输入子通道收发** |
| client 日志 | playback / record | **音频两条子通道** |



## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| capture service stopped / grab fail | 抓图服务未运行或抓屏失败 | 确认 rcserver 运行与会话建立 |
| encode fail / 花屏 / 画面模糊 | 编码异常 | 对比正常对象编码配置与版本 |
| input method / ime sync | 输入法状态不同步 | 查 inputs 上的输入法状态上送 |
| playback silent / record error | 音频播放/录音异常 | 分 playback/record 定位各自子通道 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| — | （案例库无本端工单） | — | — |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `windows`（Windows 客户端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
  见 `SKILL.md`「不适用」与「限制」）。
- 若前提不满足（如功能未授权、机型不支持），**直接判定为不支持**，回 ``KB/routing/problem-skill-map.md`` 重新路由，
  不要在不适用的环境上继续排查。

### 6.2 定位问题 → 分派到对应候选的操作流程

**不要跳过定位直接动手**。按下面三步把现象收敛到一条候选根因，再执行该候选专有的操作流程：

1. **看现象特征**：把用户描述与本端「一、本端实现流程」的阶段对号（例如卡在连接？卡在解码？画面糊？）。
2. **取日志锚点**：用本端「三、关键日志」里的关键字在日志中检索，命中哪条规则就是哪条候选
   （也可直接跑 `dsh/offline-tools/vdi/skills/vdi-pc-analyzer/scripts/analyze.py`，它按 `CAUSES` 的 `patterns` 给出 `verified=true` 的候选）。
3. **执行该候选的操作流程**：打开 `references/vdi-pc-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. **先分层**：PC 工作站服务状态 → 抓图编码与输入通道 → 终端侧会话。
2. 画面黑屏先查 rcserver 运行与会话建立；花屏/模糊查编码配置与版本。
3. 输入法异常只查 inputs 上的输入法状态；键鼠整体无响应另查键盘/鼠标注入。
4. 音频先分 playback 与 record，再查各自子通道。
5. 系统 USB 键鼠映射走 usbredir，不属本业务。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 配置项完整位置以 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列为准。

| 现象 | 调什么 | 配置位置（VDC 控制台） | 生效方式 |
|---|---|---|---|
| 与「模糊/清晰度/不清晰」相关的现象 | 桌面图像设置：**上调**图像画质（20~100%，越大越清晰越耗流量） | 策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 -> 传输优化 -> 桌面图像设置 | 重新登录生效 |

> **调优纪律**：一次只改一项，改完重新登录复测现象，确认有效再改下一项；改动前先记录原配置值以便回退。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`rcserver 日志`、`client 日志`。 优先取故障时间点前后 10 分钟的完整日志。
- **抓包**（涉及网络/连接类问题时）：终端侧 `tcpdump -i any host <vdcIP> and port 443 -nn -w line_<时间>.pcap`（Windows 用 Wireshark，过滤 `ip.addr==<vdcIP> && tcp.port==443`）；服务端侧在 VDC/SBC 上抓对应网卡，抓 1~2 分钟覆盖问题复现即可。
- **提交**：把日志包与 pcap 一并附上，并注明故障时间点、终端 sn、涉及的资源 id。

### 6.5 结论与出口

1. **已定位到候选根因** → 执行该候选的**专有操作流程**（`*-cause-catalog.md` 对应编号的
   「操作流程」表），最后一步即修复动作；修完用同一命令复测，确认现象消失。
2. **现象像多条候选** → 按「先低风险后高风险」逐条做该候选的前两步（只读命令）验证，
   命中再执行其修复步骤，不要同时改多项。
3. **落不到任何候选** → 回 ``KB/routing/problem-skill-map.md`` 按现象重新路由；
   不要在本业务内凭直觉改配置，也不要拿别的候选的流程硬套。

## 七、本端专有坑

- **122-125 工单数为 0，结论须标注为待验证假设**。
- **播放与录音是两条子通道**，不要混查。
- **USB 键鼠映射不属本业务**，走 usbredir。
