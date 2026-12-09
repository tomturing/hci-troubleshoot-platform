# 5888 上传鉴权：平台票据严格模式

> 当前状态：**严格模式**。写口只认平台签发的 `p1.v1.` 短期票据，匿名放行开关已删除。
> 最后更新：2026-12-09；背景见 `docs/solution/events/2026-12-09-SRC-2026-6672-6673-6674三报告鉴权修复.md`。

## 为什么取消阶段一

2026-11-06 曾因 acli 传输层不携带 header，临时允许上传链路匿名放行。
SRC-2026-6674 证明该兜底会被任意人利用：写垃圾包、伪造来源、覆盖客户归档。
第一性原理上，**client 能否携带 header 是实现问题，不能拿它换掉授权事实**。
正确做法是由平台按任务签发票据，写口只认票据；旧 acli 不能带票据就走 P2 代传。

## 凭据模型

| 凭据 | 用途 | 关键约束 |
|---|---|---|
| `p1.v1.<payload>.<sig>` 票据 | 唯一可改变 5888 状态的凭据 | 平台 HMAC 签发；绑定 case/filename，可含 task/channel/sha/perm；12h 过期 |
| `ACLI_UPLOAD_TOKEN` | 只读口令：`/case_status`、`/archive_status`、`/cases/status/batch` 等 | 不再赋予写权限；公开页面不再内联；上线后必须轮换 |
| `ACLI_P1_TICKET_SECRET` | 票据验签密钥 | case-service 与 5888 必须一致；缺失时写口 503、读口 401 |

写口清单：`/precheck`、`/init_upload`、`/upload_chunk`、`/upload_status/<id>`。
持全局口令或 `?token=` 访问写口一律 403；票据密钥缺失时 fail-closed。

## 票据 claims

基础字段沿用旧协议：`v` / `cid` / `fn` / `iat` / `exp` / `jti`。增量字段全部可选：

| 字段 | 含义 | 缺省 |
|---|---|---|
| `perm` | 权限列表，如 `upload` / `force` / `legacy_container` | `["upload"]` |
| `tid` | 平台任务号，服务端据此覆盖表单 `task_id` | `null` |
| `chn` | 通道 `p1_ticket` / `p2_relay`，服务端据此派生 `upload_source` | `unknown` |
| `sha` | 平台声明的合片 sha256 | 无；写侧要求表单提供并强校验 |

旧票据没有增量字段仍可验签，但**绝不隐式获得 force 或其它扩展权限**。

## 覆盖与内容强校验

- `force=1` 表单字段不再有效，只有票据 `perm` 含 `force` 才允许覆盖；
- `declared_sha256` 由票据优先写入会话，合片摘要不符立即失败且不落规范名；
- 非 zip 容器默认拒收；仅在运维显式开启 `ACLI_ALLOW_LEGACY_NON_ZIP=1` 且票据授权 `legacy_container` 时保留旧行为；
- 会话绑定票据 `jti/case/filename`，换票据无法续传别人的 `upload_id`。

## 切换顺序

1. case-service 与 5888 同时配置相同 `ACLI_P1_TICKET_SECRET`；
2. 发布 case-service（P1/P2 均现签票据）与 5888（写口严格模式）；
3. 轮换 `ACLI_UPLOAD_TOKEN`，并确认没有任何页面/脚本内联旧值；
4. 逐单验证 `[P1] 票据通过` 与归档链尾摘要。

顺序不能倒：只发 5888 不发 case-service，旧票据/全局口令都会写不进去。
旧 acli 的匿名直传会 403，这是预期行为；业务上必须改用 P2。

## 验收要点

| 用例 | 期望 |
|---|---|
| 无头 `init_upload` / `upload_chunk` | 403 |
| `?token=<全局口令>` 访问读口 | 401 |
| 全局口令访问写口 | 403 `p1_ticket_required` |
| 票据 SHA 与表单冲突 | 403 `sha256_mismatch` |
| 表单 `force=1` 但票据无 force | 403 `force_not_permitted` |
| 非 zip 且无 legacy 授权 | 合片失败，规范名不被占用 |
| 票据密钥缺失 | 写口 503 / 读口 401 |
