# DSH 插件开发与发布

DSH 普通实例和 DSH-V2 实例直接安装固定目录中的插件，不再维护版本化 `.tgz` 文件名。
插件源码、实例组合与运行目录的唯一映射位于 `plugin-manifest.json`。

## 目录与实例

| 实例 | 源码 | 容器内安装目录 |
|---|---|---|
| 普通 DSH | `dsh_v1_plugins/deepSeek-harness-wecom` | `/opt/dsh-plugins/v1/deepseek-harness-wecom` |
| 普通与 DSH-V2 共用 | `dsh_v2_plugins/ip-redactor` | `/opt/dsh-plugins/common/ip-redactor` |
| 按开关条件装配 | `dsh_v2_plugins/remote-ssh-router` | `/opt/dsh-plugins/common/remote-ssh-router` |
| DSH-V2 | `dsh_v2_plugins/wecom` | `/opt/dsh-plugins/v2/wecom` |
| DSH-V2 | `dsh_v2_plugins/session-bi` | `/opt/dsh-plugins/v2/session-bi` |
| DSH-V2 | `dsh_v2_plugins/hci-weknora-diagnosis` | `/opt/dsh-plugins/v2/hci-weknora-diagnosis` |

环境中的 `dsh.plugins.packages` 使用 `file:/opt/dsh-plugins/...` 固定地址。插件版本继续记录在各自
`package.json`；发布版本由 DSH 镜像 tag 固定，不需要同步修改安装路径。

DSH-V2 的企微通道只发送普通文本/Markdown、图片和文件，不发送问题卡、审批卡或运营反馈卡。
诊断需要补充材料时在本轮回复中列明缺口并正常结束，后续人员以自然语言补充后触发新一轮；
高风险工具审批仍使用纯文本 `/approve`、`/reject` 命令。

DSH-V2 可选接入另一台 Windows 上的 DSH 做只读知识复核。Windows 桥接插件由目标实例独立安装，配置和验收见 [Windows DSH 远程子 Agent](windows-subagent-bridge/README.md)。

## 本地开发

```bash
# 构建全部插件：安装锁定依赖、运行检查和测试、生成 dist/lib 与内容摘要
make dsh-plugins-build

# 只构建一个实例的插件
make dsh-plugins-build-v1
make dsh-plugins-build-v2

# dev-up 会先执行全部插件构建，再启动 Compose
make dev-up
```

Compose 将源码目录只读挂载到与生产镜像相同的 `/opt/dsh-plugins/...` 路径。每次构建会生成
被 Git 忽略的 `.plugin-digest`；容器入口比较源码与 profile 中已安装插件的摘要，内容变化时
先移除旧包再重新安装，并在安装后复核摘要，未变化时跳过。仅执行 `pnpm add` 不会刷新同一
`file:` 路径下已存在的 `node_modules`，因此不要据此判断升级已生效。

镜像构建还会对锁定的 DSH `0.2.1-rc.3` 回灌工作区文件浏览兼容补丁：目录列表和变更监听允许
工作区内登记的软链接（例如 `logs`）解析到外部只读工单目录，但仍拒绝绝对越界路径和 `..` 词法穿越。
这样保留日志目录的软链接设计，同时让会话页的“工作区文件”可以展开并读取其内容。

当企微群任务指定的 Q 工单目录尚未同步时，WeCom 插件会调用 `DSH_TICKET_SYNC_URL/jobs` 触发现有手动
同步任务；受理后立即回显，运行中每 3 分钟回显一次进度，`ready` 到达立即回显完成并随后开始排障。
同步轮询与排障在同一消息链内串行等待，不会出现排障回复先于同步完成回复的情况。
同步失败时，日志不存在会给出云小服、ACLI、VDI 日志获取路径和日志平台地址；服务器空间不足会提示联系接口人清理空间，且两类失败都不会误启动排障。

## 生产发布

`dsh/Dockerfile` 的插件构建阶段调用 `scripts/dsh/manage-plugins.mjs`：

1. 按各插件锁文件安装依赖；
2. 执行插件自己的检查、测试和编译命令；
3. 按 npm 文件清单直接把运行文件复制到固定目录，不生成中间压缩包；
4. 将固定目录复制进最终 DSH 镜像。

PR 只做源码构建和验证。合并到 `main` 后，CI 构建并推送 DSH 镜像，再在环境仓的
`dsh-values.yaml` 与 `dsh-offline-values.yaml` 中同时更新 `dsh.image.tag`。插件目录地址保持不变。

## 规则包

Session BI 规则包原始内容位于 `dsh/dsh_cockpit-rules/`，它与 DSH 插件源码独立。规则包按
规则包 ID 和版本目录维护，不进入 `/opt/dsh-plugins`。

新增可选版本 `hci-diagnosis@1.3.0`：集中三阶段协议，保留定向搜索与覆盖语义，加入竞争解释、
跨轮证据记录及性能/导入兼容性方法。版本目录保留原始规则，导入后需显式选择；源码新增不改变
运行环境默认版本或已有会话。版本差异、导入方式与验收清单见 [规则包维护说明](dsh_cockpit-rules/README.md)。

`hci-diagnosis@1.6.0` 将 HCI 和 VDI 业务流知识纳入同一规则包，并提供合包盘点、抓包、Windows 转储以及 EVTX/ETL/ProcMon XML 的受控工具；VDI 文本日志由 DSH 读取规则包中的 skill 文档并结合当前工单材料分析，VDI skill 只保留 Markdown 与参考文档，不包含 Python/Shell 脚本，HCI 卡慢盘与磁盘寿命由新增的 HCI 磁盘健康 skill 提供分析指引。镜像首次启动将该版本播种到 Session BI 规则目录，试点会话可显式选用；1.5.0 保留作历史回退。抓包、转储及 Windows 二进制日志解析器的源码和固定依赖见[离线专项源码](offline-tools/README.md)。

`hci-diagnosis@1.6.1` 基于 1.6.0 增补 VDI 原始组件日志包的预览归置规则、客户端/虚拟机/SBC/PC 的 IP 目录规范，以及 Windows、Linux 和终端收集工具的 IP 默认回填来源。1.6.0 保留用于历史会话和回退。

普通 DSH 与 Offline DSH 均对诊断任务强制展示初始计划：先给出「### 诊断起点」（故障现象、
诊断对象、主故障事件、时间窗口、关键线索），再给出「### 云小服 初步推测」。普通实例只展示
云小服推测；Offline 默认先取得案例候选，再与云小服推测一同展示，随后由 Harness
使用现场证据验证。

## 会话工作区与规则链接

`/data/tickets` 在两个实例中都只读挂载，继续作为原始工单材料来源。新会话的可写工作区由环境配置的
`DSH_SESSION_WORKSPACE_ROOT` 提供，按 `<工单号>/<session-id>` 分层并落在各自 home hostPath；工作区自动建立
`logs -> /data/tickets/<工单号>` 软链接，报告、临时文件和发送文件分别放在 `reports/`、`scratch/`、`output/`。

普通实例的默认规则源码为 `dsh/dsh_cockpit-rules/dsh_v1_cockpit-rule`，镜像内固定为 `/opt/dsh-rules/v1`，由
`DSH_DEFAULT_RULE_ROOT` 指定。会话创建时把该规则包顶层条目逐项软链接到会话工作区，规则源保持只读；Offline
实例继续使用 Session BI 版本化规则包目录，并把选定版本目录的全部顶层条目逐项软链接到会话工作区。旧会话保留其持久化
header 中的原 cwd，重启恢复不依赖新目录迁移。

## 跨区域远端 SSH 日志分析（马来节点）

深圳单脑（DSH小智 / DSH小服）支持按需通过共享 OpenSSH 长连接分析马来节点本地解压后的 `/sf/tickets/<工单号>/`（日志不出马来，LLM、WeKnora 与企微连接均留在深圳）。

- **默认关闭，零影响现网**：`DSH_MY_REMOTE_ENABLED` 默认为 `false`（对应 Helm Chart `remoteSsh.enabled: false`）；启用后可通过 `DSH_MY_GROUP_ALLOWLIST` 仅对灰度测试群生效。
- **路由口径**：两地同时存在同一工单时默认走深圳本地；深圳缺失时，若已配置轻量 HTTPS 元数据探测（`DSH_MY_METADATA_URL`），因企微 AI Bot 消息体通常不含群名且马来落盘目录常去掉 `G` 前缀，会直接执行毫秒级马来元数据探测（命中即走马来，未命中再回落本地未找到/国内自动同步；熔断期间非明确 `my` 工单静默降级）。未配置 `DSH_MY_METADATA_URL`（仅慢速 SSH 探测）时，国内 `Q` 开头工单（`Q\d{8,}`）在无马来标识时跳过马来探测；若群名命中同号马来工单（`GQ\d{8,}`）或显式包含马来地域标识（`马来`/`马来西亚`/`Malaysia`），以及目录本身为 `GQ\d{8,}` 或非标准目录名时，回落探测马来。也支持显式指定 `区域：马来` 或 `区域：深圳`。若启用 `DSH_MY_METADATA_URL`，必须使用与服务端 TLS 证书匹配的 `https://` 域名（如 `https://acli.sea.sangfor.com:5888/tickets/exists`），避免明文 HTTP 或裸 IP 触发 400/`ERR_TLS_CERT_ALTNAME_INVALID`。
- **长连接保活、Singleflight 与分级熔断**：支持后台 `ControlMaster` 常驻保活（`DSH_MY_KEEPALIVE_ENABLED=true`，探测超时放宽至 `DSH_MY_PROBE_TIMEOUT_MS=15000`）与异常 socket 自愈；并发探测执行 Singleflight 去重；连续失败达到 `DSH_MY_FAILURE_THRESHOLD=3` 后进入 60s 退避熔断（`DSH_MY_FAILURE_BACKOFF_MS`），熔断期间非明确马来目录静默降级为本地未找到。
- **可观测性与元数据演进通道**：所有跨区路由与探测日志携带唯一 `trace_id`（`probe_error` 包含 `killed`、`signal`、`exitCode`、`stderr`），支持通过 `DSH_MY_METRICS_PORT` 暴露 Prometheus `/metrics` 指标并配套 `deploy/helm/hci-platform-obs/rules/alert_rules.yml` 告警规则；支持配置 `DSH_MY_METADATA_URL`（如对接马来 `backend/log-server` 5888 端口的 `GET /tickets/exists?ticket=<工单号>`，需全局 Bearer 鉴权）切换至轻量 HTTP 元数据探测。
- **镜像预装**：`dsh/Dockerfile` 已内置 `openssh-client` 并将官方 `@deepseek-ai/dsh-{ssh,fs-ssh,subprocess-ssh,sandbox-ssh}` 预装至 `/opt/dsh-ssh-runtime`，满足只读根文件系统容器零联网启动要求。
