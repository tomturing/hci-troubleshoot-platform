---
name: vdc-authproxy-analyzer
description: >
  深信服 VDI「vdc-authproxy」业务专项排障分析器。

  CAS：终端在 VDC 登录页提交用户名密码 → mod_twf 转发 nodejs(cas_auth.js) → nodejs 请求 CASLoginURL 解析登录表单并填入凭据模拟提交 → 取 ticket → CASValidateURL 校验 → 解析返回字段做用户组/描述等映射。短信：VDC 按模板组装请求参数 → 以 HTTP/HTTPS 请求短信服务器 → 短信服务器发送短信。

  **典型症状**：CAS 认证对接后登录失败；CAS 认证不生效；CAS 认证提示用户名密码错误；对接 CAS 后已导入用户无法认证；无法发送短信。
  **排查链路**（4 段，逐段比对锚点、定位最后正常节点）：前置门槛（能力边界） → 配置层 → 连通层（VDC → 对方） → 协议层（请求与返回）。
  **可定位的根因范围**（11 条候选，示例）：CAS 登录需要验证码；CAS 请求中密码参数加密；已导入 VDC 的用户未勾选第三方认证；短信接口需要多参数拼接 MD5 / base64 / 其它算法。
  **首要易误判**：把「验证码/密码加密/多参数 MD5」当故障排查。
  用于：现象命中上述症状时，按业务链路逐段比对平台侧日志锚点，定位最后一个确认正常的
  节点，用 `dsh/offline-tools/vdi/skills/vdc-authproxy-analyzer/scripts/analyze.py` 对 11 条候选根因给出 verified/degraded 结论（每条结论附
  日志原文或 KBS 案例号）。

  业务面：VDC 平台侧（与终端品牌/形态无关）。以日志与 KBS 历史案例为依据，无依据的现象只列为待验证假设。
---

# vdc-authproxy-analyzer

> **运行模式：自动**。本 SKILL 由排障流水线自动调用，**不做交互式提问**。
> 上下文（终端类型、日志路径、问题时间）全部来自 `--context` 传入的上下文
> 文件；信息不足时在报告中标注缺失项并给出需补采集的日志，而不是向用户发问。

## 1. 适用 / 不适用

**适用**：

- CAS 认证对接后登录失败
- CAS 认证不生效
- CAS 认证提示用户名密码错误
- 对接 CAS 后已导入用户无法认证
- 无法发送短信
- 短信平台对接后发送测试短信无反应
- 短信接口多参数 MD5 不支持
- 短信 content-type 限制

**不适用**：

- 现象属于其它业务链：回业务流总册 §0 索引重新定位 SKILL。
- **本业务是 VDC 平台侧业务**：CAS 认证由 VDC 的 `mod_twf` + nodejs `cas_auth.js` 完成，短信由 VDC 按模板组装请求发出。**终端只承载浏览器/登录页**，**证据全在 VDC**（nodejs 日志、`tcpdump`、系统日志 `[SMS_SP]`）。**在终端日志里找 CAS/短信对接问题必然找不到**。

支持端：VDC 平台侧（与终端品牌/形态无关）。

## 2. 业务链路

```
1) CAS：用户在 VDC 登录页提交用户名密码（必须在 VDC 页面提交）
2) mod_twf 把认证请求转发到 nodejs cas_auth.js
3) nodejs 请求 CASLoginURL 登录页并解析登录表单
4) 填入用户名密码模拟提交，返回中取 ticket
5) 用 CASValidateURL 校验 ticket
6) 解析返回字段，按接收配置映射用户组/描述等
7) 短信：VDC 按模板组装参数并发 HTTP(S) 请求到短信服务器
8) 短信服务器执行发送
```

**定位法**：沿链路自上而下，找到**最后一个在日志中有成功证据的节点**，其下一个
节点所在平台即为首要排查对象。跨平台的链路，断点通常落在日志“最后一次出现”的
那个节点之后。

## 3. 工作流（自动执行，顺序不可跳）

1. **读总览**：`references/vdc-authproxy-knowledge.md`（链路 + 平台组件差异对照 + 常见误判）。
   总览中的「链路定位法」是后续定位最后正常节点的依据，本步仍为必读。
2. **跑脚本（脚本先行）**：对全部候选执行一次，得到 `verified` / `degraded` 结论：

```bash
python3 dsh/offline-tools/vdi/skills/vdc-authproxy-analyzer/scripts/analyze.py --context <ctx.md> --terminal-type <端> --cause-id all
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
4. **按需读候选根因**：`references/vdc-authproxy-cause-catalog.md` **不预读全文**——按第 2 步结果节选：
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
    报告，把 `pending_confirmations`（skill 级待确认项，见 `dsh/offline-tools/vdi/skills/vdc-authproxy-analyzer/scripts/analyze.py`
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
| 01 | 阶段一：前置门槛 | CAS 登录需要验证码（图形/短信），不支持 | vdc_log, apache_log |
| 02 | 阶段一：前置门槛 | CAS 请求中密码参数加密（前端 JS 加密/加盐），不支持 | vdc_log |
| 03 | 阶段一：前置门槛 | 已导入 VDC 的用户未勾选第三方认证（不走 CAS） | vdc_log, apache_log |
| 04 | 阶段一：前置门槛 | 短信接口需要多参数拼接 MD5 / base64 / 其它算法，不支持 | vdc_log |
| 05 | 阶段二：配置层 | 第三方认证地址配置错误（本库中无 CASLoginURL 键） | vdc_log, apache_log |
| 06 | 阶段二：配置层 | 短信请求模板变量占位符错误 | vdc_log |
| 07 | 阶段二：配置层 | 短信 content-type 与平台要求不一致（556 以下不可配） | vdc_log |
| 08 | 阶段三：连通层 | VDC 无法连接 CAS/短信服务器（地址不通 / 域名解析） | vdc_log |
| 09 | 阶段三：连通层 | 集群下 smssp 绑定 LAN 口集群 IP，客户只放开 WAN 口导致连不上 | vdc_log |
| 10 | 阶段三：连通层 | 低级版本 https 请求错用 80 默认端口 | vdc_log |
| 11 | 阶段四：协议层 | nodejs 解析第三方登录表单/ticket 失败（node_auth_psw 组件报错） | vdc_log, apache_log |


## 8. 参考

- 《CAS 认证对接问题排查》（2024.08.14）Chapter 2 原理 / Chapter 3 案例
- 《VDC 短信平台对接问题排查》（2024.08.14）Chapter 2 原理 / Chapter 3 案例
- `/usr/lib/node_modules/node_auth_psw/cas_auth.js`（CAS 认证主要逻辑，591R2 及之前）
- `/sf/etc/sangfor/ssl/clusterd/sms_clusterd.conf` 与 `/sf/mfs/etc/sangfor/ssl/clusterd/sms_clusterd.conf`（smssp 绑定网口）
- 配置入口：桌面云设置 → 认证设置 → 第三方接口认证设置（CAS）；配置短信模板 → 请求模板（短信）

## 9. 转交出口（本业务查不出来时去哪）

| 转到 | 什么情况下转 | 转过去查什么 |
|---|---|---|
| `vdc-addomain-analyzer` | **域/LDAP 认证本身**不通（未走到 CAS/短信） | AD 连接、命中条件、认证范围 |
| `vdc-cluster-analyzer` | 短信网关/认证服务在**集群切换后**失联 | 集群绑定与 IP 归属 |

## 10. 输出契约

`status=ok`：逐条 `verified=true|false`；`status=degraded`：对应条
`verified=null` + `degraded_reason=log_not_found` + `missing_log_kinds`。
本业务无终端维度，不会返回 `unsupported_terminal`。
脚本退出码：`0` 正常（含 degraded），`2` 致命（context 缺失 / 端口或 cause 非法）。

**`no_match` 托底块**：所有候选均无 `verified=true` 时自动附加，五个字段——
`excluded`（被日志证据排除的候选及首条证据行）、`insufficient`（证据不足的
degraded 项）、`missing_log_kinds`（缺失日志类型及其 context 字段）、
`pending_confirmations`（本 skill 级待确认项，见 `dsh/offline-tools/vdi/skills/vdc-authproxy-analyzer/scripts/analyze.py` 的
`PENDING_CHECKS`）、`next_user_actions`（下一步需要用户执行的操作）。
工作流「未命中托底」步的结论以此块为准。
