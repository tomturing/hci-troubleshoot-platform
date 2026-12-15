---
name: vdi-client-certauth-analyzer
description: >
  深信服 VDI「client-certauth」业务专项排障分析器。

  终端以客户端证书 / USB Key / 智能卡向 VDC 完成证书链校验与 CA 绑定认证。

  **典型症状**：选择证书 / USB Key 登录后提示证书无效 / 证书链不受信；USB Key PIN 错误，或插入后客户端识别不到；证书认证失败但同一账号密码登录正常；整批终端（同镜像/同批次）证书登录同时失效。
  **排查链路**（4 段，逐段比对锚点、定位最后正常节点）：凭据获取 → 证书链校验（mod_ssl） → CA 绑定与身份 → 签发 twfid。
  **可定位的根因范围**（9 条候选，示例）：证书库为空 / 客户端读不到可用证书；USB Key 未识别 / 驱动异常 / PIN 错误；mac：证书预导入失败；证书链不受信。
  **首要易误判**：把“证书列表为空”当成 VDC 拒绝。
  用于：现象命中上述症状时，按业务链路逐段比对分端日志锚点，定位最后一个确认正常的
  节点，按本 SKILL 的日志锚点逐条核对 9 条候选根因，结论须附
  日志原文或 KBS 案例号。

  覆盖支持端 windows / mac / linux / debian / android4 / android8。以日志与 KBS 历史案例为依据，无依据的现象只列为待验证假设。
---

# vdi-client-certauth-analyzer

> **使用方式：DSH 分析指引**。本 SKILL 由 DSH 在诊断过程中按需读取，不执行 Python 分析脚本。
> 分析对象、日志路径和故障时窗来自当前工单绑定材料与对话上下文；信息不足时在报告中标注缺失项并给出需补采集的日志。

## 1. 适用 / 不适用


**适用**：

- 选择证书 / USB Key 登录后提示证书无效 / 证书链不受信
- USB Key PIN 错误，或插入后客户端识别不到
- 证书认证失败但同一账号密码登录正常
- 整批终端（同镜像/同批次）证书登录同时失效
- 证书流程访问 VDC 超时/失败（疑似客户端进程被 https/http 代理环境变量劫持，见下）

> **代理环境变量必查**：部分 PC VDI 客户端用 libcurl 发 https/http 请求，libcurl 会**默认读取进程环境变量 `https_proxy`/`http_proxy`/`HTTPS_PROXY`/`HTTP_PROXY`/`ALL_PROXY`**，代理不可达或指向错误地址会导致客户端访问 VDC 失败、表现为认证/证书流程超时失败。排查访问 VDC 失败时**务必先**检查客户端进程环境变量：
> - Linux：`cat /proc/<VDI客户端PID>/environ | tr '\0' '\n' | grep -i proxy`
> - Windows：procexp 选中 VDI 客户端进程 → Properties → Environment 选项卡，检查是否有 http/https proxy 环境变量
>
> 有代理配置且不可用/地址错误 → 清理或改正后重试登录。

**不适用**：

- 现象属于其它业务链：回业务流总册 §0 索引重新定位 SKILL。
- aphone / iphone 未接证书库与 USB Key 通道，不支持证书认证。

支持端：windows / mac / linux / debian / android4 / android8。

## 2. 业务链路

```
1) 终端获取凭据（本地证书库 / USB Key / HID / 预置证书 / 预导入钥匙串）
2) 终端以证书私钥签名，向 VDC 提交证书认证请求
3) vdc::httpd(mod_ssl) 校验证书链，把 SSL_CERT_ERR_NUM 传给 servlet
4) vdc::mod_twf_cluster(login_cert servlet) 校验证书与 CA 绑定，签发 twfid
5) 终端保存登录态（此后与用户名认证同链路，见 §1.2）
```

**定位法**：沿链路自上而下，找到**最后一个在日志中有成功证据的节点**，其下一个
节点所在平台即为首要排查对象。跨平台的链路，断点通常落在日志“最后一次出现”的
那个节点之后。

## 3. 工作流（自动执行，顺序不可跳）

1. **读总览**：`references/client-certauth-knowledge.md`（链路 + 各端差异对照 + 常见误判）。
   总览中的「链路定位法」是后续定位最后正常节点的依据，本步仍为必读。
2. **按候选清单核对证据**：按本 SKILL 的链路、§7 候选根因和对应 cause-catalog 的日志锚点，在当前工单日志中定向检索并回读原文，逐条记录“有支持证据 / 被反证排除 / 证据不足”。DSH 不执行 Python 分析脚本，不以脚本输出作为结论。
3. **校验历史案例（无代码时）**：用 `kbs-consult` / KBS REST 检索本业务历史案例
   （Pattern 层，按 issue 编号）。**未提供源码时，只允许基于日志与 KBS 案例下结论，
   不得凭想象推断代码行为。**
   命中高相似案例（oracle §3.8 五维评估 ≥70%）时，把案例根因映射到 §7 候选
   根因编号，第 2 步已按候选清单核对证据，把该编号候选作为优先核对对象；证据不足时补日志后再确认，并把案例的解决
   方案作为推荐操作主线——验证不通过仍以日志证据为准（§3.9 优先级）。
4. **按需读候选根因**：`references/client-certauth-cause-catalog.md` **不预读全文**——按第 2 步的候选核对结果节选：
   有支持证据的候选读其 `### <编号>` 小节（操作流程表是推荐操作
   主线的来源）；证据不足的候选读其小节核对日志锚点与所需日志（补采集
   的依据）；未命中但日志有可疑迹象的候选，读小节复核锚点
   后再决定是否排除。
5. **按需读端文档**：依 `terminal_type` 只读对应端文档（见 §4 表），**不预读**
   ——仅当证据不足项需按「排障步骤」补采集、或第 7 步要定位日志路径（取 §二「相关进程」表的代码目录与日志文件）时读；该文档
   含本端实现流程、进程/代码目录/日志文件、关键日志、错误日志、历史案例、
   排障步骤。
6. **按需读服务端**：若链路涉及 VDC/云主机，读 §5 表中对应 `server-*.md`，核对 VDC
   侧配置与该业务 servlet 的行为。
   仅当候选涉及服务端侧（VDC/云主机）时读；候选
   全部落在端侧时跳过本步。
7. **定位日志路径**：用 `vdi-Log-Reading` 和当前工单盘点结果（`support_bundle_map` / `support_search`）确定本业务所需日志的真实文件路径，再据此读取日志。
8. **补采集**：证据不足或日志缺失的候选按缺失日志类型列为待补项；补到后重新核对，未补到不得当“已排除”。
9. **未命中托底**：全部候选均无支持证据时，逐条列出被反证排除的候选、证据不足的候选、缺失日志类型、待确认项，并给出下一步需要用户执行的操作；不得在这时臆断某个候选为真。
10. **出结论**（见 §6 严谨性要求）。
## 4. 支持端与端知识文档

| 终端 | 端知识文档 |
|---|---|
| Windows 客户端 (`windows`) | `references/client-certauth-windows.md` |
| macOS 客户端 (`mac`) | `references/client-certauth-mac.md` |
| Linux 客户端 (`linux`) | `references/client-certauth-linux.md` |
| Debian 瘦终端 (`debian`) | `references/client-certauth-debian.md` |
| Android4 瘦终端 (`android4`) | `references/client-certauth-android4.md` |
| Android8 瘦终端 (`android8`) | `references/client-certauth-android8.md` |

读端文档时确认 `terminal_type` 与表中 `(id)` 一致；不在表内的端，不适用本业务，应换端或换业务核对。

## 5. 服务端知识文档

| 服务 | 文档 |
|---|---|
| VDC 中心管理器 | `references/server-certauth-vdc.md` |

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
| 01 | 阶段一：凭据获取 | 证书库为空 / 客户端读不到可用证书 | client_log |
| 02 | 阶段一：凭据获取 | USB Key 未识别 / 驱动异常 / PIN 错误 | client_log |
| 03 | 阶段一：凭据获取 | mac：证书预导入失败（CSMonitor） | client_log |
| 04 | 阶段二：证书链 | 证书链不受信（SSL_CERT_ERR_NUM≠0） | vdc_log, client_log |
| 05 | 阶段三：CA 绑定 | 证书 CA_ID 与 VDC 配置不匹配 / 客户端绑定失败 | vdc_log |
| 06 | 阶段四：身份与成功 | 证书通过但未返回身份 cookie / twfid | client_log, vdc_log |
| 07 | 阶段一：凭据获取 | 时间偏差致证书尚未生效 / 校验失败（linux 无自动校时） | client_log, system_log |
| 08 | 阶段一：凭据获取 | 证书丢失：刷机 / 恢复出厂（android8，整批或单台） | client_log |
| 09 | 阶段一：凭据获取 | windows：提权失败导致证书私钥不可访问 | client_log |


## 8. 参考

- 业务流总册 vdi-kbs-business-flows.md §1.3
- 各端业务流文档 vdi-kbs-business-flows-<端>.md §3.3
- 平台参考 references/server-platform-vdc.md（login_cert servlet / mod_ssl）

## 9. 转交出口（本业务查不出来时去哪）

**https/http 请求失败先代用工具类**：当现象表现为"证书流程访问 VDC 超时/失败 / TLS 握手失败 / 证书报错 /
返回 4xx·5xx"，即认证链路卡在"客户端经 https/http 访问 VDC"这一段时，**直接调用
`vdi-client-https-analyzer`** 分析该 https 请求失败成因（证书校验 / 加密套件 / 代理环境变量 / 可达性 /
应用层），把其候选结论作为本业务的上游证据，再回到本业务候选定位证书认证语义层根因。

本业务未声明其余转交出口。**若已按上方阶段走完仍无证据**，回到 `vdi/KB/routing/problem-skill-map.md` 按现象重新路由，**不要在本业务内凭直觉改配**。

## 10. 输出要求

不执行 Python 分析脚本。逐条给出候选结论和依据：

- **有支持证据**：写出当前工单内日志相对路径、原文行与对应候选编号。
- **被反证排除**：写出反证原文及排除理由。
- **证据不足**：写明缺失日志类型和最少补采项，不得称为“已排除”。
- 全部候选均无支持证据时，逐条列出已排除项、证据不足项、缺失日志与下一步需用户执行的操作；不得臆断某候选为真。
