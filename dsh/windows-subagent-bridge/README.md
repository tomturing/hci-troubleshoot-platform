# Windows DSH 远程子 Agent 与企微返修

`dsh-offline` 的 `hci-weknora` 预设可把一条 HCI 知识问题交给另一台 Windows 上的 DSH。Windows 桥接插件加载到目标 DSH 的 **同一 Host 进程**，为每次请求创建独立的 `hci-windows-readonly` 会话，并使用目标实例配置的默认模型。父端采用 `windows-dsh` 外部 provider，普通诊断 workflow 继续使用 `fork`。

企微返修使用独立入口。工单群完成目录绑定后，操作人员回复「确认返修」或「确认返修 Q2026120400001」即可触发返修。企微群中机器人 @ 提及可能位于正文开头或末尾，两种格式都会识别。消息必须来自企微准入策略允许的发送人，且包含同一工单号或省略工单号。工单号取自群绑定的工单目录。服务只校验群绑定、工单一致性和返修幂等状态。平台先在 SQLite 原子登记，Windows 接口返回 HTTP 202 和会话 ID 后，独立会话执行消息 `返修工单Q2026120400001`。平台按配置间隔查询状态，取得终态后向企微原群通知。Windows 业务预设负责实际返修。

返修触发词按包含关系识别：消息正文任意位置出现「确认返修」都会进入返修入口；原有群绑定、发送人准入、工单一致性与幂等门禁继续生效。

Windows 集成是可选能力。平台缺少 URL、令牌或有效轮询间隔时只禁用 Windows 复核和返修，并记录告警，主会话、企微通道、WeKnora 和其他插件继续启动。

## 两台主机的网络路径

```text
平台主机上的 dsh-offline 容器或 Pod
  → Windows 主机的内网 HTTP 地址（例如 http://192.168.1.20:3091）
  → Windows 本机内网地址:3091 上的 DSH 桥接插件
  → Windows DSH 会话
```

由平台侧发起 HTTP 请求，Windows 侧在同一请求中返回结果。桥接插件绑定 Windows 内网地址，平台侧 URL 填写容器或 Pod 可解析、可达的 Windows 地址。Windows 主机防火墙和平台侧出口策略需允许 TCP 3091。跨网段时，先通过已配置的专网路由或 VPN 建立可达性。两端各自使用本地工作区和 SQLite。

## Windows 侧

Windows Desktop `0.2.2-rc.5` 使用 `desktop` profile。在 Windows 获取本目录后通过 PowerShell 7.2 或以上版本执行。令牌由部署方生成和分发，使用至少 32 个 URL 安全字符。

```powershell
Set-Location C:\src\hci-troubleshoot-platform\dsh\windows-subagent-bridge
$env:HCI_WINDOWS_SUBAGENT_TOKEN = Read-Host -MaskInput 'Windows DSH 桥接令牌'
$env:HCI_WINDOWS_SUBAGENT_WORKSPACE = 'C:\DSH\remote-workspace'
$env:HCI_WINDOWS_SUBAGENT_BIND = '0.0.0.0'
$env:HCI_WINDOWS_REPAIR_PRESET = 'standard'
New-Item -ItemType Directory -Force $env:HCI_WINDOWS_SUBAGENT_WORKSPACE | Out-Null
$bridgePackage = npm pack
if ($LASTEXITCODE -ne 0) { throw 'Windows DSH 桥接插件打包失败' }
dsh plugin --profile desktop add (Join-Path $PWD $bridgePackage)
```

通过同一环境启动或重启目标实例。Windows 服务和桌面应用须将上述变量注入真正启动 DSH 的进程。验证时保持实例已配置可用的默认模型。桥接插件本身不需要配置 `HCI_WINDOWS_SUBAGENT_URL`；该变量属于平台侧，用于告诉 dsh-offline 访问桥接的地址。直连模式把桥接监听在 Windows 内网地址或 `0.0.0.0:3091`，仅在 Windows 防火墙中允许平台主机访问 3091。桥接使用 HTTP 和 Bearer Token 鉴权，不需要反向代理。

启用返修时，在 Windows DSH 启动环境设置 `HCI_WINDOWS_REPAIR_PRESET` 为目标实例现有的返修预设 ID。桥接通过 Desktop 的 Session Controller 在 `HCI_WINDOWS_SUBAGENT_WORKSPACE` 对应的 DSH 工作区为每个工单创建一个持续会话。平台继续使用上述 `/v1/tasks` URL 和令牌，返修会话路径由服务推导为同一 Windows 主机下的 `/v1/repair-sessions/<ticket-id>`。同一工单的后续消息通过 POST 继续进入原会话；Windows 预设自行决定实际创建多少张返修单。

在 Windows 本机另一个终端验证监听与鉴权时，使用相同令牌。

```powershell
$headers = @{ Authorization = "Bearer $env:HCI_WINDOWS_SUBAGENT_TOKEN" }
Invoke-RestMethod http://192.168.1.20:3091/v1/tasks/health -Headers $headers
```

## dsh-offline 侧

- **Compose** 在平台主机的 `.env` 配置 `DSH_OFFLINE_WINDOWS_SUBAGENT_URL=http://<Windows内网IP>:3091/v1/tasks`、`DSH_OFFLINE_WINDOWS_SUBAGENT_TOKEN` 和可选的 `DSH_OFFLINE_WINDOWS_REPAIR_POLL_INTERVAL_MS=10000`。间隔单位毫秒，允许 1000–300000。执行 `make dsh-plugins-build-v2` 构建企微与诊断插件并更新摘要，然后按项目 Compose 启动方式重新创建 `dsh-offline`。
- **Helm/GitOps**：使用包含新版插件的镜像，并在 `dsh-offline-plugin-credentials` 中统一新增 `HCI_WINDOWS_SUBAGENT_URL`、`HCI_WINDOWS_SUBAGENT_TOKEN`、`HCI_WINDOWS_REPAIR_POLL_INTERVAL_MS` 三个键。持续会话不依赖轮询间隔；旧 `/v1/repairs` 兼容入口仍可用时，轮询间隔单位毫秒，允许 1000–300000。`dsh.pluginSecretName` 配置为该 Secret，改动 Secret 后确保 Pod 重新创建以读取新值。
- **关闭**：移除 URL 并重新创建 `dsh-offline`，`hci_windows_consult` 即不加载。Windows 侧按 profile 卸载桥接插件并重启，回收反代路径和令牌。

## 验收

1. 从实际 `dsh-offline` 容器或 Pod 请求桥接 HTTP 的 `/v1/tasks/health`，分别确认错误令牌返回 401、正确令牌返回 `{"ok":true}`。
2. 在 `hci-weknora` 会话发送「请用 Windows DSH 复核：虚拟机开机超时时，如何区分存储延迟和控制通道等待？」确认调用 `hci_windows_consult`、Windows 新建专用会话，并且两端桥接日志可按同一个 `trace_id` 核对。
3. 用模拟 Windows 会话验证返修 PUT `/v1/repair-sessions/<ticket-id>` 返回 HTTP 202，GET 同一工单路径返回 `sessionId`；随后 POST 同一路径发送补充，确认仍使用相同 `sessionId`。知识复核任务仍有 60 秒服务端上限；持续返修会话不因每条补充创建新的远端会话。
4. 复测普通 `workflow` 的本地诊断和证据回读。Windows 返回的文本只供复核，报告仍通过本地证据门禁。

知识复核只传工具实参中的一条问题。工具提示要求调用方只组织脱敏现象，没有通用自动脱敏器，验收请用合成问题。知识复核预设只允许已注册的 `hci_kb_*` 只读查询工具中的固定四项。没有对应工具的普通 Windows DSH 使用模型通用知识。远程任务以 Windows DSH 会话持久化策略为准，每次新建会话。桥接总并发上限为 2，任务地址和近期取消回执保存在内存中。

## 返修验收与结果

从运行中的 `dsh-offline` 容器或 Pod，用相同令牌请求 Windows HTTP 的 `/v1/repair-sessions/health`。HTTP 200 表示持续返修入口已打开，HTTP 401 表示令牌未通过，HTTP 503 表示返修入口未启用或桥接正在退出。健康检查只读，适合先验证跨主机的 DNS、TCP、HTTP 和鉴权。

返修会话 PUT `/v1/repair-sessions/<ticket-id>` 返回 HTTP 202 时，响应体包含 `status=accepted`、稳定 `sessionId` 及可选 Windows 回显。随后对同一工单使用 POST 发送 `{requestId,message}`，会话仍复用原 `sessionId`；GET 返回连接状态、最近历史回显、`messages` 未确认事件数组和会话 ID。`messages=[]` 表示没有新的待转发事件，不能把历史 `text` 再当成新消息。重复的 `requestId` 只有在工单和正文哈希一致时才幂等返回；复用 ID 但内容不一致会拒绝。平台发送企微成功后再调用 `/ack`，ACK 失败只重试确认，不重新发送正文。查询不触发新会话。实际返修单号及数量只来自 Windows 原始回显。

使用测试工单和不会提交真实返修的 Windows 预设，依次验证建议未送达、确认工单号不符、重复确认、跨群确认，以及 Windows 交互和终态返回。成功终态为 `返修成功 Q2026120400001`，显式失败终态为 `返修失败 Q2026120400001`。Windows 侧统一使用当前实际工单号，结果必须来自已完成的会话。权限审批、补充信息请求、平台查询超时、连接中断和无法识别的输出均返回返修异常，由人员到 Windows 会话核对。企微会先确认接单，再主动向原群发送最终状态。重复确认可重新查询同一个 Windows 任务。

两端 SQLite 分别记录已确认的工单和收到的返修请求。Windows 进程重启时会把未完成任务标记为 `interrupted`；平台进程重启后，人员在原群再次回复确认可恢复对同一任务 ID 的查询。平台没有收到终态时须按状态未知核对，取消会话也无法撤回已在 Windows 提交的返修。可用双方日志中的 `trace_id` 和 Windows 会话 ID 对账。

从仓库根执行 `node --test dsh/windows-subagent-bridge/bridge.test.mjs` 可验证 HTTP 往返、鉴权、取消及宿主工具接线。测试在本机回环启动临时桥接，DSH Agent 用测试替身。
