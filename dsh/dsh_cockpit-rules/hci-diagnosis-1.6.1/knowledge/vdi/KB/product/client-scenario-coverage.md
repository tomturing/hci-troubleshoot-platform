# 《常见案例分析》场景覆盖矩阵

> 审计对象：`客户端场景分析.xlsx ·《常见案例分析》`（人工梳理的 36 条现场案例）。
> 审计目标：确认 `vdi-troubleshoot` 业务 skill 是否覆盖这些场景与排障步骤，并补齐缺口。
> 审计时间：2026-11-15。

## 一、结论摘要

| 结论 | 数量 | 说明 |
|---|---|---|
| 原有 skill 完全覆盖 | 1 | #33 开机蓝屏（`vdi-vdesk-boot-repair` + `vdi-windump-analyzer`） |
| 原有 skill **部分覆盖** | 11 | 主链路有 skill，但"本机环境"侧因缺失 |
| 原有 skill **未覆盖** | 24 | 全在客户端本机环境/安装/会话/定制包/报表域 |
| 本次补充后覆盖 | 36 | 新增 `vdi-client-localenv-analyzer`（34 条候选根因）+ 3 条路由 |

**根因判断**：原 skill 体系按"请求链路分段"设计（选路→认证→资源列表→接入→协议→外设→安全），
而《常见案例分析》里约 2/3 的问题发生在**链路之外**的终端本机环境——这是缺口的结构性来源，
不是遗漏了某一条。

## 二、覆盖矩阵

状态：**原覆盖**（原有 skill 即可闭环）/ **部分**（主链路有 skill，本机侧因缺）/ **新增**（本次补齐）。

| # | 原始现象（摘要） | 原主责 SKILL | 审计结论 | 现覆盖于 | 补强动作 |
|---|---|---|---|---|---|
| 1 | 客户端启动后闪退/崩溃 | 无（仅 `windump` 分析 dump） | 未覆盖 | `localenv` 05/06/10 + `windump` | 新增候选根因（多显卡、残留、librvlclip） |
| 2 | 登录成功但无法接入/拉起虚拟机 | `vdi-vdesk-connect-analyzer`、`vdi-client-rcvisitor-analyzer` | 部分 | 原 skill + `localenv` 11/12 | 补代理/杀软侧因入口 |
| 3 | 远程控制/协助一直提示安装控件 | 无 | 未覆盖 | `localenv` 03 | 新增（JGZL 定制包版本匹配） |
| 4 | 黑边/分辨率/缩放/双屏/模糊 | `vdi-vdesk-display-analyzer`、`vdi-vdesk-resolution-analyzer` | 部分 | 原 skill + `localenv` 20/21 | 补黑边与画质增强侧因 |
| 5 | 导航条/任务栏异常（三屏误触） | 无 | 未覆盖 | `localenv` 22 | 新增 |
| 6 | Win11 繁体系统登录失败/乱码 | 无 | 未覆盖 | `localenv` 32 | 新增（准入策略描述语言） |
| 7 | 端口被占用/冲突（扫描仪不可用） | 无 | 未覆盖 | `localenv` 07 | 新增（15000/SangforPromoteService） |
| 8 | TLS 协议不安全/网络不通 | 无 | 未覆盖 | `localenv` 14 | 新增 |
| 9 | 配置代理后无法连接 VDC | `vdi-atrust-login-analyzer`（仅 Atrust） | 部分 | 原 skill + `localenv` 11 | 补系统/客户端代理侧因 |
| 10 | 防火墙/安全软件/网络策略拦截 | 无 | 未覆盖 | `localenv` 12 | 新增 |
| 11 | 安装/更新 1605/1604、解压失败 | `vdi-client-update-analyzer`（升级流程） | 部分 | 原 skill + `localenv` 01/02 | 补安装器错误码与组件缺失 |
| 12 | 无法登录/登录超时/注销异常 | `vdi-client-userauth-analyzer`、`vdi-client-tcmgr-analyzer` | 部分 | 原 skill + `localenv` 16/18/19 | 补 temp 策略文件与注销侧因 |
| 13 | "查询登录状态超时"/"已存在VDI连接" | 无 | 未覆盖 | `localenv` 16/17 | 新增 |
| 14 | "已打开一个资源"注销重登仍提示 | 无 | 未覆盖 | `localenv` 17 | 新增 |
| 15 | 获取服务配置信息失败 | 无 | 未覆盖 | `localenv` 33 | 新增（硬件特征码/IO Control） |
| 16 | sdxc_agent 端口监听异常 | 无 | 未覆盖 | `localenv` 08 | 新增（53430） |
| 17 | 单终端会话异常退出（rvlsession） | `vdi-vdesk-connect-analyzer`（连接失败） | 部分 | 原 skill + `localenv` 09 | 补目录创建失败侧因 |
| 18 | 远程应用打不开（RemoteApp/OTC） | `vdi-sbc1-apps-analyzer`、`vdi-sbc2-apps-analyzer` | 部分 | 原 skill + `localenv` 04 | 补 RemoteAppClient PATH |
| 19 | 域名解析异常/无法更新空间 | `vdi-client-line-analyzer`（DNS 解析为空） | 部分 | 原 skill + `localenv` 13 | 补第三方 SDP 劫持侧因 |
| 20 | 客户端性能异常（CPU/卡顿/PPT） | `win-etl-analyzer`（ETL 分析） | 部分 | 原 skill + `localenv` 26/27 | 补外设驱动/硬解侧因 |
| 21 | 剪切板异常/复制后崩溃 | `vdi-vdesk-clipboard-analyzer` | 部分 | 原 skill + `localenv` 10 | 补 librvlclip 崩溃侧因 |
| 22 | 扫码/二维码定制功能异常 | 无 | 未覆盖 | `localenv` 28 | 新增（定制包） |
| 23 | 打开客户端无法自动连接 VDC | 无 | 未覆盖 | `localenv` 28 | 新增（定制包引入） |
| 24 | Web 登录界面空白 | 无 | 未覆盖 | `localenv` 15 | 新增 |
| 25 | 单资源反复连接超时（需强制重启资源） | `vdi-vdesk-3d-analyzer`（3D 授权） | 部分 | 原 skill + `localenv` 34 | 补显卡授权/VDDisplay 保活 |
| 26 | 输入法无法切换/无法输入中文 | `vdi-vdesk-input-analyzer`、`vdi-sbc1-apps-analyzer` | 部分 | 原 skill + `localenv` 24 | 补一体化控件/微软输入法兼容 |
| 27 | VNC/控制台键鼠无响应 | `vdi-vdesk-display-analyzer`（显存不足黑屏） | 部分 | 原 skill + `localenv` 25 | 补显存不足致键鼠无响应 |
| 28 | 超时自动注销策略不生效 | 无 | 未覆盖 | `localenv` 19 | 新增 |
| 29 | 控件/资源一直提示下载 | 无 | 未覆盖 | `localenv` 03/02 | 新增 |
| 30 | 报表中心/导出数据不对 | 无 | 未覆盖 | `localenv` 30 | 新增（真实 IP/CSCM） |
| 31 | xdlp 敏感信息泄露告警 | 无 | 未覆盖 | `localenv` 31 | 新增（研判：正常导出） |
| 32 | 全屏被桌面云内容遮挡 | 无 | 未覆盖 | `localenv` 23 | 新增（全屏置顶策略） |
| 33 | 单台终端开机蓝屏 | `vdi-vdesk-boot-repair` + `vdi-windump-analyzer` | 原覆盖 | 原 skill | 无需补（598/VMware 驱动按蓝屏流程走） |
| 34 | 注销后无法登录/提示注销 | 无 | 未覆盖 | `localenv` 18 | 新增（temp 策略/接入校验） |
| 35 | 单个物理电脑无法正常接入 | `vdi-client-rcvisitor-analyzer`（仅点资源无反应） | 部分 | 原 skill + `localenv` 11/12/13 | 补本机兜底（含"重装系统"出口） |
| 36 | 定制包迁移评估（说明类） | 无 | 未覆盖 | `localenv` 29 | 新增（评估而非排障） |

## 三、本次补齐的落地物

1. 新增 SKILL：`skills/vdi-client-localenv-analyzer/`
   - `SKILL.md`（DSH 分析指引、工作流与输出要求）
   - `references/client-localenv-knowledge.md`（分层定位法与误判清单）
   - `references/client-localenv-cause-catalog.md`（34 条锚点/日志/操作流程/预期）
   - `references/client-localenv-steps.md`（36 条原案例 + Q 号 + 人工要点）
2. 路由：`references/skill-routing.md` 新增「阶段 6：客户端本地环境 / 人工常见案例」3 行
   （覆盖全部 11 组症状）。
3. 审计：本文件。

## 四、未闭环 / 建议后续增强

| 项 | 现状 | 建议 |
|---|---|---|
| #4 黑边/画质增强 | `vdesk-display` 主流程未含"上下黑边"判定 | 在 `vdesk-display` cause 中补"黑边=宽高比/4K 校验"分支 |
| #2 接入失败中的代理/杀软 | 本 skill 只给入口与操作，服务端判据仍在 vdesk-connect | 在 `vdesk-connect` 补"代理必直连"前置检查 |
| #33 598 过程包 vs VMware 驱动 | 走蓝屏流程可定位，但无"过程包兼容矩阵" | 在 `boot-repair` 补过程包/驱动版本对照 |
| #25 显卡授权/保活 | 3D skill 有授权章节，无"单资源反复超时"判据 | 在 `vdesk-3d` 补"授权服务器在线性"检查 |
| 端差异 | localenv 以"跨端共性"组织，未逐端展开 | 若安卓/鸿蒙客户端案例增多，再按端补文档 |

上述 4 项属**增强而非缺口**（问题已有 skill 可闭环，只是判据不够精细），建议按现场频次排序后迭代。

