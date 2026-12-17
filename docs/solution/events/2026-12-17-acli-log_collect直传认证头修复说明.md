# acli log_collect P1 直传上传请求丢失认证头修复说明

> 面向对象：负责优化/修改 acli `log_collect` 插件的 Agent
> 背景：工单 `Q2026121600687` 在全链路排查中确认，5888 已启用严格鉴权（`ACLI_P1_REQUIRE_AUTH=1`）后，所有节点 P1 直传都在 `/init_upload` 被 401 拒绝。平台侧只能被迫走 P2 中转或靠浏览器主流程兜底；要从根上恢复 P1，需要修复 acli log_collect 插件。

## 1. 现场证据（事实）

### 1.1 本次事故

- 工单：`Q2026121600687`
- 任务：`27f91778-c9e0-4a7a-b9b9-406e5bffae20`，trace：`lc-Q2026121600687-1797490963925`
- 节点：`10.5.34.110`，acli：`1.0.4`（build time `2026-12-14 21:39:19`）
- 交付方式：`acli_direct`（P1 直传），产物 `1.26 GiB`
- 结果：采集 `completed`，但上传失败、节点包未交付，5888 无归档件。

节点侧 `log_collect.log`：

```
INFO: 2026-12-17 15:02:49 plugin:281: collect log run command to collect log
  ... /sf/data/local/acli/plugins/log_collect/plugin 'create' -s 'Q2026121600687' ...
  -u '[{"url": "http://acli.sangfor.com.cn:5888/", "headers": {"Authorization": "Bearer p1.v1...."}, "basic_auth": {}}]'

2026-12-17 15:15:04,440 - sfd_main.py[line:714] - INFO: Start run send collect log result to remote,
  remote-urls: [{"url": "http://acli.sangfor.com.cn:5888/", "headers": {"Authorization": "Bearer p1.v1...."}, "basic_auth": {}}]
2026-12-17 15:15:04,758 - remote_transfer.py[line:310] - ERROR: Failed upload file error:
  401 Client Error: UNAUTHORIZED for url: http://acli.sangfor.com.cn:5888/init_upload
2026-12-17 15:15:07,001 - remote_transfer.py[line:310] - ERROR: Failed upload file error:
  401 Client Error: UNAUTHORIZED for url: http://acli.sangfor.com.cn:5888/init_upload
```

5888 `upload_server.log`：

```
2026-12-17 15:15:05,382 - WARNING - 鉴权失败: /init_upload from 120.236.33.249 scheme=none header=no
2026-12-17 15:15:05,382 - INFO - [REQ] ip=120.236.33.249 method=POST path=/init_upload status=401
2026-12-17 15:15:07,625 - WARNING - 鉴权失败: /init_upload from 120.236.33.249 scheme=none header=no
2026-12-17 15:15:07,625 - INFO - [REQ] ip=120.236.33.249 method=POST path=/init_upload status=401
```

关键点：
1. 平台通过 `-H 'Authorization: Bearer p1.v1.<ticket>'` 下发了票据；插件日志里的 `-u` JSON 也已经带上了 `headers.Authorization`。
2. 5888 收到的 `/init_upload` 请求是 `scheme=none header=no`，即**请求里完全没有 `Authorization` 头**。
3. 5888 返回 401 后插件重试一次（2 次尝试）即放弃，进度写 `日志收集结果发送状态：失败`，采集仍报完成、包留在 `/sf/data/local/acli/tmp/data/log_collect/Q2026121600687.zip`（未自删）。

### 1.2 影响面

- 5888 于 `2026-12-10 19:10` 切换 `ACLI_P1_REQUIRE_AUTH=1`（见平台仓库事件 `docs/solution/events/2026-12-10-SRC-2026-6773-6775两报告复核与加固.md`）。
- 切换后截至本工单：平台 `log_collect_task` 中 `acli_direct` 任务 0 条 P1 直接交付成功；5888 日志中来自节点的 `/init_upload` 全部 `鉴权失败 ... scheme=none header=no`。
- 同一现场不同节点的公网来源 IP 均复现（58.210.163.22、218.28.165.35、61.160.117.130、113.108.13.8、14.17.101.39、120.236.33.249），说明不是单个节点网络/代理剥离头，而是客户端行为。
- 只有平台服务端 `14.17.59.69` 发出的 P2 代传/核验请求能带票据通过。

## 2. 根因

### 2.1 直接根因：`remote_transfer.py` 传输层丢弃了认证信息

此前源码审查与黑盒实测已经确认（见平台仓库 `docs/solution/events/2026-11-03-P1直传票据闭环.md`、`docs/solution/events/2026-11-06-P1直传鉴权放宽与两阶段开关.md`）：

- acli `log_collect` 插件进程实际上已经收到 `-u` 的 JSON 配置（含 `url`、`headers`、`basic_auth`），也收到 `-H` 参数。
- 但 `remote_transfer.py` 中 `http_transfer` / `TransferToSangfor.upload_init` / `chunk_upload` 是最小实现：
  - `requests.post(...)` 硬编码 `headers={}`；
  - 解析得到的 `remote_dict["headers"]`、`auth`、`basic_auth` 从未传入请求；
  - `-H`、`-L`（`--url-header`）、`-U/-P`（Basic）属于“解析层支持、传输层不用”的死参数；
  - `-u` 只接受 3 个 sangfor 域名并硬编码拼接 `/init_upload`，自定义 path 被吞掉（当前事故不阻塞于域名白名单，但影响验收与扩展）。

因此 `init_upload` 请求天然不带任何认证头；5888 一旦开启鉴权，P1 必然 100% 401。

### 2.2 为什么平台侧的票据闭环没有救回来

平台侧已经按设计完成：
- 平台签发 per-task P1 票据（`p1.v1.<payload>.<hex>`，HMAC-SHA256，绑定工单号与产物名）；
- bridge 把票据拼进 `-u` 的 `headers` 同时以 `-H 'Authorization: Bearer ...'` 下发（当前 bridge 实现）；
- 5888 侧对 `p1.v1.` 前缀做验签（票据类请求验证通过会打印 `[P1] 票据通过`）。

但票据在 acli 传输层被丢弃，5888 日志连 `[P1] 票据拒绝` 都不会出现——因为请求根本没有携带头（`header=no`）。

### 2.3 次生问题（建议同批优化）

1. 发生上传失败时 `progress.json` 的 `upload_error` 为空（现场字段 `"upload_error": ""`），平台只能从原始 stdout tail 或进程日志看到 `状态：失败`，无法自动区分 401/网络超时/目录错误。建议把最近一次上传失败原因（HTTP status + 路径 + 简短原因，不带凭据）写入 `upload_error`。
2. 上传失败后只重试 1 次即返回，但节点仍打印 `cluster task collect success!`（采集成功与上传失败没有区分），容易让上层误判“已成功”。保持采集状态语义不变的前提下，应让上传失败的状态与原因明确可见。
3. 凭据脱敏：修复后不得在日志、`progress.json`、异常堆栈、命令行回显中输出完整 `Authorization`/票据值（平台侧已对 command 做脱敏，但 acli 自身日志也不能泄露）。

## 3. 修复目标（必须满足）

1. **所有上传链路请求必须携带配置的认证信息**：
   - `POST /init_upload`
   - `POST /upload_chunk`（每个分片请求）
   - 任何 `GET/POST /upload_status/*`、收尾/完成/进度查询请求（如果实现中存在）
   - 如存在 `/precheck` 或其它上传前置请求，同样携带
2. **兼容平台现有三种传参路径**（至少前两种必须落地）：
   - `-u '<JSON array>'` 中每个对象的 `headers`（平台当前通过它透传票据）；`basic_auth` / 旧字段 `auth` 一并生效；
   - bridge 当前实际下发使用的 `-H 'Authorization: Bearer ...'` 全局请求头；
   - `-L 'index:Header-Name:value'` URL 特定请求头（可选但建议补齐，保证 CLI 帮助与实际行为一致）。
3. **多 URL 目标场景**：`-u` 为数组时，每个 URL 使用自己对象的 `headers`/`basic_auth`；`-H` 作为全局头对所有目标生效；`-L` 按目标索引生效（并在实现/帮助里明确 index 语义）。
4. **向后兼容**：未配置任何认证信息时，行为与旧版一致（匿名上传，配合 5888 relaxed 模式可用）。
5. **失败行为**：
   - 收到 401/403 时不得标记为上传成功；
   - 保留节点压缩包（不得自删）；
   - 重试次数有上限，避免 401 风暴；错误信息包含 HTTP 状态与失败端点（如 `401 Unauthorized /init_upload`），但绝不包含凭据；
   - 将可读的失败原因写入 `progress.json` 的 `upload_error`（建议）。
6. **不得修改上传协议契约**：`/init_upload`（`filename`/`file_size`）、`/upload_chunk`（`upload_id`/`chunk_index`/`chunk_total`/`chunk`）、完成判据 `{"status": "complete"}` 保持现状；只修复认证头/凭据透传。

## 4. 建议修改点（实现指引）

以下按插件结构定位，具体行号以实际代码为准：

1. `remote_transfer.py`
   - 去掉请求构造处的 `headers={}` 硬编码；
   - 抽一个统一的请求参数构造函数，例如：
     ```python
     def build_request_kwargs(remote_dict, url_index=0, global_headers=None, url_headers=None):
         headers = {}
         # 1) 全局 -H 请求头
         headers.update(global_headers or {})
         # 2) 当前 URL 的 -L 请求头（若实现）
         headers.update(url_headers or {})
         # 3) -u JSON 中该 URL 的 headers 优先级最高
         headers.update(remote_dict.get("headers") or {})
         auth = None
         basic = remote_dict.get("basic_auth") or {}
         # 按仓库现有字段名取 username/password（兼容 auth 旧字段）
         if basic.get("username") or basic.get("user"):
             auth = (str(username), str(password or ""))
         return {"headers": headers, "auth": auth}
     ```
   - `upload_init`、`chunk_upload`（以及所有对 5888 的请求）全部使用该 kwargs 调用 `requests.post/get`；
   - 不要只给 `/init_upload` 加头而漏掉 `/upload_chunk`（服务端对每个分片请求都会鉴权）。
   - 如果 `-L` 的 index 定义是“引用预先配置的目标地址”而不是 `-u` 数组下标，请按实际 CLI 语义落实并在日志/帮助里写清楚，避免再次出现“参数解析了但语义对不上”的死代码。
2. 插件主逻辑（`sfd_main.py` / `plugin` 参数解析部分）
   - 确认 `-u` JSON 解析后把完整对象传给 `remote_transfer`，不要把 `headers`、`basic_auth` 在中间层丢掉；
   - 确认 `-H` / `-L` 的值被解析为 dict 并向下传递；
   - 将上传失败的 `HTTPError` 响应摘要写入 `progress.json` 的 `upload_error`；
   - 确保日志/异常输出对 `Authorization`、`basic_auth` 密码做脱敏。
3. 测试基座
   - 增加可注入 base URL 的单测/本地 HTTP server 测试，验证实际出站请求头（不依赖真实 5888）。

## 5. 验收标准

### 5.1 单元/本地集成验收（必须先通过）

- 用本地 mock HTTP server 捕获请求：
  1. 仅 `-u` headers：`/init_upload`、`/upload_chunk` 均收到 `Authorization: Bearer <ticket>`；
  2. 仅 `-H 'Authorization: Bearer <ticket>'`：两类请求均携带；
  3. `-u` JSON `basic_auth`（及旧 `auth` 若存在）：请求携带 Basic 认证；
  4. `-L` 指定头：仅对对应 URL index 生效（若实现该能力）；
  5. 多 URL 列表：目标 A 的分片/初始化请求带 A 的头，目标 B 带 B 的头；
  6. 无任何认证配置：请求不带 Authorization，与旧行为一致；
  7. 失败场景：mock 返回 401 时，插件不得报上传成功、不得删除 zip、`progress.json` 的 `upload_error` 包含 `401` 与端点且不包含票据明文；重试次数有上限；
  8. 日志脱敏：stdout、`log_collect.log`、`progress.json` 中不出现票据/密码明文。

### 5.2 真实 5888 严格鉴权验收（发布门禁）

在 5888 保持 `ACLI_P1_REQUIRE_AUTH=1`（strict）的前提下，用修复后的 acli 构建发起一条真实 P1（`acli_direct`）工单：

1. 5888 `/acli/logs/upload_server.log` 出现 `[P1] 票据通过: case=... jti=... path=/init_upload ...`，随后 `/upload_chunk` 全部带凭据通过，**该工单无 `鉴权失败` 记录**；
2. `/upload_progress?filename=...` 返回 `status=done`，`uploaded_size == file_size`，分片齐全，含 digest；
3. `/archive_status` 返回 `found=true`、体积与任务记录一致；
4. 平台 `/verify-archive` 返回 `verified=true`，任务 `delivery_status=delivered`；
5. 节点 `progress.json` 显示上传成功；成功后压缩包按既有逻辑自删（或按现行为处理），无告警；
6. 负向验收：将票据改错/删除后发起一次上传，5888 返回 401，acli 明确报错并保留 zip；不得误报成功。

### 5.3 回归验收

- 5888 `ACLI_P1_REQUIRE_AUTH=0`（relaxed）下匿名直传仍成功；
- P2（`bridge_relay`）链路不受影响；
- 1.0.x 已有 `-u` 多 URL、`-m/-d/-i` 等参数行为不回归；
- 采集成功/失败状态语义、`progress.json` 结构兼容旧平台读方。

### 5.4 投放与平台联动门禁

- 修复后的 acli 必须随 HCI 产品构建/节点升级渠道分发（HCI 6.12+ 已集成 aCLI，独立安装包会被安装器拒绝；不要依赖现场手工重装）。
- 平台侧在确认现场节点 acli 实际将头带出（`[P1] 票据通过` 出现）之前，不应把 P1 设为默认；验收通过后平台再逐步恢复 P1 选项。
- 修 acli 后仍需确认平台侧探针能力判定（当前仅从 `--help` 是否存在 `--header` 判断）能识别真正修复的 build。

## 6. 交付清单（给修改 acli 的 Agent）

- [ ] `remote_transfer.py`：`/init_upload`、`/upload_chunk` 等所有上传请求透传 `headers` / `basic_auth` / `-H` /`-L`，移除 `headers={}` 硬编码；
- [ ] 插件参数解析层：确保 `-u` JSON 的 headers 与 `-H`/`-L` 全程传递，不丢失；
- [ ] 失败原因写入 `upload_error`，日志与错误信息脱敏；
- [ ] 单元测试覆盖 5.1 全部场景；
- [ ] 提供可复现的真实 5888 strict 验收记录（含时间、工单、5888 日志 `[P1] 票据通过`、`/upload_progress` 状态）；
- [ ] 回归 relaxed/P2 并记录结果。
