---
status: active
category: deploy
audience: developer, operator
last_updated: 2026-12-16
owner: team
---

# PreSync 迁移 hook 镜像拉取超时阻塞整个 sync

> 一句话：PR #1838 明明改对了，管理台「外置存储专项」的默认收集清单却还是 0 条 ——
> 不是代码错了，也不是 ArgoCD 坏了，是 PreSync hook 在 15 分钟 deadline 内没把
> 127MB 的 `db-migrate` 镜像拉下来（实测 23 分钟），失败一次就让整个 sync 停在 Sync 阶段之前。

---

## 1. 现象

用户截图：`https://acli.sangfor.com.cn:4888/admin/log-collect-scenarios` →
「默认场景」→「外置存储专项」，页面显示「平台默认快照 · 0 条」。

此前 PR #1836 加了 asyscol 场景与白名单，PR #1838 补回了遗漏的
`backend/case-service/app/data/spc_catalog/asyscol.json` 快照，用户据此发问：
「为什么合并了 PR#1838 这里还是空的？」

## 2. 排查路径（含一次错误归因与纠正）

### 2.1 确认代码侧没问题

| 检查项 | 结论 |
|---|---|
| `origin/main` 是否含 `asyscol.json` | 是（`cd6b5f01`），单条 `script` 项 |
| `M_WHITELIST` 是否含 `asyscol` | 是 |
| 本地跑 `catalog_items("asyscol")` | 1 条 |
| `log_collect_scenario` 字典行 | 已登记（`enabled=true`，`sort_order=95`） |
| `log_collect_default_scenario` 覆写表 | 8 行覆写，**无** `asyscol` 行 → 该模块必走快照 |

### 2.2 但运行中的镜像里没有这个文件

staging 的 case-service 跑的是 `20261215-1222-1390713`（对应 #1836 的 squash commit，
正是漏掉 `asyscol.json` 的那次）。进 Pod 实测：

```
模块数: 11   含 asyscol: False
catalog_items("asyscol") 条数: 0
```

镜像 `20261216-0152-cd6b5f0`（含 #1838）CI 已构建、env 仓库也已把 tag 改好，
但 Deployment 一直没切过去。

### 2.3 卡点：PreSync hook 失败，sync 到不了 Sync 阶段

```
operationState.phase = Running
message: waiting for completion of hook batch/Job/db-migrate-20261215-1222-1-010
Job status: FailureTarget (DeadlineExceeded)
```

`hook-delete-policy: BeforeHookCreation,HookFailed` 使失败的 Job 被清理并由 ArgoCD 重试，
但**每次重试都重复同一失败**：因为 Job 的 `activeDeadlineSeconds: 900`，而 Pod 主容器
一直停在 `Pulling image`。

kubelet 自己报告的耗时（不是推测）：

```
podCreationTimestamp  = 10:29:03
firstStartedPulling   = 10:29:04
lastFinishedPulling   = 10:52:03   → 22m58s
```

### 2.4 被否掉的错误假设

第一轮排查曾把根因归为「Clash 代理劫持了 ghcr 的 CDN（blob 只 0.03 MB/s）」。
该结论**错误，已撤回**：

- `198.18.0.x` 是 Clash/Mihomo TUN 模式的标准 fake-ip 段，`github.com` 等所有域名都这么解析
  （`198.18.0.70`），是正常工作方式，不是针对 ghcr 的劫持；
- 同一环境下 GitHub codeload 实测 7.2 MB/s，链路本身正常；
- 用宿主机 `python urllib` 测 ghcr 下载速度，那条路径**不经过 containerd**，
  不能代表节点实际拉取速率 —— 方法论错误。

真正的事实只有一条，且有 kubelet 自己的指标支撑：**拉取耗时 23 分钟 > deadline 15 分钟**。

## 3. 时间线（staging，2026-12-16 CST）

| 时间 | 事件 |
|---|---|
| 09:57:48 | sync 触发，PreSync hook 创建 `db-migrate-20261215-1222-1-010` |
| 10:13:00 | 第 1 次尝试 900s 到点 → `DeadlineExceeded`，HookFailed 清理 |
| 10:29:03 | 重试创建 `...-qgkmn`，开始拉取镜像 |
| 10:52:03 | 拉取完成（`lastFinishedPulling`），耗时 22m58s |
| 10:56:28 | hook 重试 `...-bp4nr`，镜像已缓存，4.2s 启动完成 |
| 10:58:33 | ArgoCD sync **Succeeded**，case-service 切到 `20261216-0152-cd6b5f0` |
| 之后 | 管理台「外置存储专项」显示「平台默认快照 · 1 条」，路径字段 `asyscol.py` |

结论：**PR 改对了，ArgoCD 也没坏**，是「部署尚未完成」；缺陷在于阈值把一次正常但慢的
拉取误判成了失败。

## 4. 修复

| 文件 | 改动 |
|---|---|
| `deploy/helm/hci-platform/values.yaml` | `dbMigrate.activeDeadlineSeconds: 900 → 2400`（40 分钟；覆盖 23 分钟实测的 ~1.7 倍余量），补注释说明原因 |
| `deploy/helm/hci-platform/templates/hooks/db-migrate-job.yaml` | 模板默认值 `default 900 → 2400`，补注释 |
| `deploy/helm/hci-platform/tests/hooks_selfheal_test.yaml` | 断言值 900 → 2400 |
| `docs/deploy/pitfalls/k8s.md` + `_index.md` | 新增 D-033（编号注册 + 路由表 + 正文） |
| `docs/deploy/部署设计.md` | §9.6 规则 2 补充「阈值须覆盖冷缓存拉取」的量化基线 + 变更历史 |

「卡住收敛为失败」的语义不变：仍然会超时失败并触发 HookFailed 自愈链，只是不再把
一次正常但慢的拉取误杀。其余三个 hook（`db-seed` / `smoke-test` / `hci-sim-db-migrate`）
使用 `postgres:15-alpine` 等公共镜像，本地通常已缓存，不调整。

## 5. 验收

- `helm unittest deploy/helm/hci-platform --strict`：22 suites / 97 tests 全通过；
- `python3 scripts/ci/check_argocd_app_sync_invariants.py`：通过；
- 文档门禁：frontmatter / 腐化 / 变更历史节 / 模块文档同步；
- 现场验证：下一次 schema 变更（冷缓存）时，hook 不再在拉取完成前被判超时。
