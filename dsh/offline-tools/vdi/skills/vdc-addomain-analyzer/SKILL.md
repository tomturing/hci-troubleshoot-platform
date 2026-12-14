---
name: vdc-addomain-analyzer
description: >
  深信服 VDI「vdc-addomain」业务专项排障分析器。

  终端提交用户名密码 → VDC 依次向各认证服务器发起认证（任一成功即通过）→ 认证成功取 guid 并映射角色/资源 → 用户导入走域管理员+过滤条件在指定 OU 拉取用户与 OU → 改密走内部 rpcclient 请求域控 → aTrust 联动时由 VDC 与 aTrust 交换用户信息后上线接入。

  **典型症状**：域用户登录提示用户名密码错误；域用户导入失败；导入用户数为 0 或只有 2000 个；域用户登录成功但没有资源；域用户接入不了以前使用的虚拟机。
  **排查链路**（5 段，逐段比对锚点、定位最后正常节点）：配置层（认证服务器与过滤条件） → 连通层（VDC → 域控） → 认证层（逐台认证与 guid） → 映射层（角色与资源） → 特殊路径（改密 / aTrust / 老虚拟机接入）。
  **可定位的根因范围**（13 条候选，示例）：认证服务器未启用 / 协议或类型配置错误；用户过滤条件错误导致导入 0 用户/部分用户导不进；域控不支持分页查询；VDC 无法访问域控。
  **首要易误判**：只看最终「登录失败」就断言域控坏。
  用于：现象命中上述症状时，按业务链路逐段比对平台侧日志锚点，定位最后一个确认正常的
  节点，用 `dsh/offline-tools/vdi/skills/vdc-addomain-analyzer/scripts/analyze.py` 对 13 条候选根因给出 verified/degraded 结论（每条结论附
  日志原文或 KBS 案例号）。

  业务面：VDC 平台侧（与终端品牌/形态无关）。以日志与 KBS 历史案例为依据，无依据的现象只列为待验证假设。
---

# vdc-addomain-analyzer

> **运行模式：自动**。本 SKILL 由排障流水线自动调用，**不做交互式提问**。
> 上下文（终端类型、日志路径、问题时间）全部来自 `--context` 传入的上下文
> 文件；信息不足时在报告中标注缺失项并给出需补采集的日志，而不是向用户发问。

## 1. 适用 / 不适用

**适用**：

- 域用户登录提示用户名密码错误
- 域用户导入失败
- 导入用户数为 0 或只有 2000 个
- 域用户登录成功但没有资源
- 域用户接入不了以前使用的虚拟机,仅限版本591和591R1
- 修改域用户密码失败
- aTrust 联动域用户不显示资源
- AD/LDAP 认证服务器连不通

**不适用**：

- 现象属于其它业务链：回业务流总册 §0 索引重新定位 SKILL。
- **本业务是 VDC 平台侧业务**：终端只负责把明文用户名密码交给 VDC，**认证动作、用户导入、改密、aTrust 信息交换全在 VDC**（`sangfor-apache` 登录日志 + `rpcclient` + `cloudmgrd`）。**在终端日志里找 AD 认证结果必然找不到**；终端侧报「用户名密码错误」只是转述 VDC 的返回值。

支持端：VDC 平台侧（与终端品牌/形态无关）。

## 2. 业务链路

```
1) 终端采集用户名密码并提交 VDC
2) VDC 依次向各认证服务器发起认证（LDAP/LDAPS）
3) 任一认证服务器成功即通过，全失败返回失败
4) 认证成功取 guid，按 OU 映射/安全组映射解析角色与资源
5) 用户导入：域管理员 + 过滤条件在指定 OU 拉取用户与 OU
6) 改密：VDC 内部 rpcclient 请求域控（445 端口）
7) aTrust 联动：VDC 与 aTrust 交换用户信息后上线接入
```

**定位法**：沿链路自上而下，找到**最后一个在日志中有成功证据的节点**，其下一个
节点所在平台即为首要排查对象。跨平台的链路，断点通常落在日志“最后一次出现”的
那个节点之后。

## 3. 工作流（自动执行，顺序不可跳）

1. **读总览**：`references/vdc-addomain-knowledge.md`（链路 + 平台组件差异对照 + 常见误判）。
   总览中的「链路定位法」是后续定位最后正常节点的依据，本步仍为必读。
2. **跑脚本（脚本先行）**：对全部候选执行一次，得到 `verified` / `degraded` 结论：

```bash
python3 dsh/offline-tools/vdi/skills/vdc-addomain-analyzer/scripts/analyze.py --context <ctx.md> --terminal-type <端> --cause-id all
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
4. **按需读候选根因**：`references/vdc-addomain-cause-catalog.md` **不预读全文**——按第 2 步结果节选：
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
    报告，把 `pending_confirmations`（skill 级待确认项，见 `dsh/offline-tools/vdi/skills/vdc-addomain-analyzer/scripts/analyze.py`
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
| 01 | 阶段一：配置层 | 认证服务器未启用 / 协议或类型配置错误 | vdc_log |
| 02 | 阶段一：配置层 | 用户过滤条件错误导致导入 0 用户/部分用户导不进 | vdc_log |
| 03 | 阶段一：配置层 | 域控不支持分页查询，只能导入 2000 用户 | vdc_log |
| 04 | 阶段二：连通层 | VDC 无法访问域控（LDAP 端口或 445 不通） | vdc_log |
| 05 | 阶段三：认证层 | 用户凭据错误或用户无登录权限 | vdc_log |
| 06 | 阶段三：认证层 | guid 为空导致密码正确也登录失败（591+，关联了策略/条件策略/临时权限/认证范围） | vdc_log |
| 07 | 阶段三：认证层 | 用户名大小写与 VDC 记录不一致 | vdc_log |
| 08 | 阶段四：映射层 | OU 映射用户组未关联角色 / 角色未关联资源 / 资源被禁用 | vdc_log |
| 09 | 阶段四：映射层 | 安全组映射未配置（5.5.6 不生效需补丁） | vdc_log |
| 10 | 阶段五：特殊路径 | 修改域用户密码失败（445 不通 / 管理员无权限 / 域密码策略 / 仅主域控可改） | vdc_log |
| 11 | 阶段五：特殊路径 | 虚拟机认证服务器 ID 与用户认证方式不匹配（591/591r1 接入老虚拟机失败） | vdc_log |
| 12 | 阶段五：特殊路径 | aTrust 联动域用户不显示资源（大小写 / 配置了获取目录标识） | vdc_log |
| 13 | 阶段六：虚拟机自动加域链路 | 虚拟机自动加域失败——agent 未接入、域名解析/139/445 不通、手动加域可对照、VDC 协议或 OU 配错 | vdc_log |


## 8. 参考

- 《VDC AD 域问题排障指南》（2024.08.26）Chapter 1 原理 / Chapter 2 常规排查 / Chapter 3 案例
- `rpcclient`（VDC 内置工具，验证域控可达与凭据）
- `sf-session info <session> | grep 'user.id'`（判定是否本地已导入用户）
- `journalctl -u sangfor-apache -f`（登录日志，含 guid）

## 9. 转交出口（本业务查不出来时去哪）

| 转到 | 什么情况下转 | 转过去查什么 |
|---|---|---|
| `vdc-authproxy-analyzer` | 域认证已通但**接入 CAS/短信二次认证**失败 | 第三方认证对接与短信平台 |
| `vdc-cluster-analyzer` | **认证服务器绑定关系**在集群切换后错乱（591/591r1 ID 不匹配） | 集群主备与绑定关系 |

## 10. 输出契约

`status=ok`：逐条 `verified=true|false`；`status=degraded`：对应条
`verified=null` + `degraded_reason=log_not_found` + `missing_log_kinds`。
本业务无终端维度，不会返回 `unsupported_terminal`。
脚本退出码：`0` 正常（含 degraded），`2` 致命（context 缺失 / 端口或 cause 非法）。

**`no_match` 托底块**：所有候选均无 `verified=true` 时自动附加，五个字段——
`excluded`（被日志证据排除的候选及首条证据行）、`insufficient`（证据不足的
degraded 项）、`missing_log_kinds`（缺失日志类型及其 context 字段）、
`pending_confirmations`（本 skill 级待确认项，见 `dsh/offline-tools/vdi/skills/vdc-addomain-analyzer/scripts/analyze.py` 的
`PENDING_CHECKS`）、`next_user_actions`（下一步需要用户执行的操作）。
工作流「未命中托底」步的结论以此块为准。
