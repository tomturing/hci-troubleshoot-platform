# WeCom channel for ordinary dsh

0.1.39 将计划门禁作用域改为当前诊断问题。追问、质疑、补充日志与继续复用已有计划；
只有独立声明行 `新问题：` / `新的故障：` / `新诊断问题：` / `重新开始诊断：` 才重置。
普通实例从持久会话事件恢复已有计划，不依赖 Offline 的 SQLite 案件核心。

0.1.38 为绑定日志目录的诊断任务增加可见计划门禁：任何日志、文件或 Workflow 工具调用前，
Assistant 必须先展示包含「### 诊断起点」（故障现象、诊断对象、主故障事件、时间窗口、关键线索）
与 Harness 候选、验证目标和区分判据的初始计划。普通实例没有 WeKnora
案例能力，不生成案例候选；信息查询任务不经过该门禁。

The ordinary dsh instance uses this plugin for WeCom group tasks and Web first-task messages. Both entries accept the same first-message syntax:

```text
目录：Q2026112601073；问题：虚拟机备份失败
```

The directory must exist below `WECOM_WORKSPACE_ROOT`. WeCom creates a bound group Session; a Web Session validates the same directory before its first model step and records a durable task marker and scoped instruction. When `DSH_SESSION_WORKSPACE_ROOT` is configured, each session gets a writable `<ticket>/<session-id>` directory with a read-only `logs` link and links to the complete `DSH_DEFAULT_RULE_ROOT` package. This plugin does not install Session BI or create versioned `Q...-v...` rule directories.
