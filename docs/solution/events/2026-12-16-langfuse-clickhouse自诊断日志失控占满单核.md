# 2026-12-16 Langfuse ClickHouse 自诊断日志失控占满单核

## 现象

宿主机（aihci，兼 GNOME 桌面）持续卡顿排查中发现 `clickhouse-server`（`hci-observability/langfuse-clickhouse`）长期占满 1 核 CPU（cgroup limit cpu=1），且与业务负载无关：

- 业务数据仅约 17 MB（`observations` 15 MB / 15176 行 + `traces` 1.79 MB / 1349 行），最后一次业务写入停在 2026-11-11。
- `system.text_log` 累积 **52.24 GiB / 8.6 亿行**（建库 186 天，无 TTL）。
- `system.merges` 常驻 31 个并发合并，最长一个 `metric_log` 合并跑了 68 分钟 progress=0。
- 另有 2026-11-12 发起的 `MATERIALIZE INDEX idx_created_at` mutation 在 `observations`/`traces` 上卡死 34 天，持续产生 "Not enough idle threads to apply mutations" 日志。

## 根因（自放大循环）

镜像默认 `logger.level=trace` 且 `text_log.level=trace`：

1. 每次后台合并/TTL 重算/mutation 重试都写 Trace/Debug 日志进 `text_log`（实测 5 分钟 5.5 万行，约 93 行/秒）。
2. `text_log` 自身是 MergeTree，新 part 又触发合并，合并再写日志 → **日志驱动合并、合并制造日志**的死循环。
3. PVC `local-path` 声明 2Gi 但容量不强制，实际写到宿主共享盘 58 GiB（宿主盘 87% 使用率，与 2026-11-12 磁盘压力事故同源风险）。

## 处置（2026-12-16 已在 staging 现场执行）

1. 在线 DDL 给 `system.text_log` / `metric_log` / `asynchronous_metric_log` / `trace_log` 加 `TTL event_date + INTERVAL 3 DAY DELETE`（DDL 已持久化在数据目录，Pod 重建不丢）。
2. `DROP PARTITION` 清掉 2026-06 ~ 2026-11 历史分区（仅 system 自诊断日志，业务表未动；`traces` 1349 行 / `observations` 15176 行复核完好）。text_log 52.24 GiB → 3.08 GiB，宿主盘余量 285G → 310G+。
3. `KILL MUTATION` 终止卡死 34 天的两个 `MATERIALIZE INDEX`（数据仅 17 MB，索引物化无意义；Langfuse 若恢复使用会由 migration 重新发起）。
4. 容器内热更 `config.d/zz-log-level.xml`：logger/text_log 降为 `warning`，metric_log 刷盘 30s、asynchronous_metric_log 60s。写入速率 6763 行/分 → 633 行/分（**-91%**）。

## 本 PR 固化（防止 Pod 重建后配置丢失）

- `deploy/helm/hci-platform-obs/templates/langfuse.yaml`：新增 ConfigMap `langfuse-clickhouse-config`（zz-log-level.xml），以 subPath 只读挂载到 `/etc/clickhouse-server/config.d/`；Pod 注解 `checksum/config` 绑定 `langfuse.clickhouse.logLevel`，改级别即触发重建生效。
- `values.yaml`：新增 `langfuse.clickhouse.logLevel: warning`，排障可临时调回 `trace`。
- 注意：该 Deployment 受 ArgoCD `hci-platform-obs-staging`（selfHeal=true）管控，容器内手工写入的 config.d 文件在 Pod 重建后会丢失，必须由本 chart 承载。

## 验证

- `helm lint` / `helm template` 通过；渲染产物确认 ConfigMap、subPath 挂载、checksum 注解齐全。
- 现场 `SYSTEM RELOAD CONFIG` 后实测写入速率下降 91%；合并队列 31 → 10 并持续收敛（存量 part 消化需要时间，CPU 回落滞后于写入收敛）。

## 补充（同日二次验证）

- **TTL 不随 Pod 重建保留**：system.* 日志表每次启动按配置重建，ALTER 加的 TTL 在 Pod 重建后丢失（实测新 Pod SHOW CREATE 无 TTL）。已在 chart 中用 postStart 钩子幂等重放 4 张表的 3 天 TTL。
- **postStart 首版时序缺陷**：`SELECT 1` 就绪不代表 system 日志表已建全，一次性 ALTER 有 3/4 张报 UNKNOWN_TABLE 被 `|| true` 吞掉。改为逐表重试后仍观察到「ALTER 成功但 TTL 随后消失」——system 表在启动后期还会被再次重建覆盖。
- **最终修法：配置级 TTL**（ClickHouse 官方支持 `<text_log><ttl>` 等子键，建表时直接带上）：在 ConfigMap 的 zz-log-level.xml 里为 4 张日志表声明 `<ttl>event_date + INTERVAL 3 DAY DELETE</ttl>` + `<ttl_only_drop_parts>1</ttl_only_drop_parts>`，删除 postStart 钩子。ttl_only_drop_parts 让过期整分区直接 DROP，避免逐行 TTL mutation 在 3.6GiB 上限下 OOM 重试。
- **metric_log 大合并 OOM 死循环**：130 part 的 TTL mutation 在 3.6GiB 内存上限下反复 OOM 重试（5 分钟 394 次 Error），是降载后 CPU 仍 100% 的残余根因。对纯自监控表 `metric_log`/`asynchronous_metric_log`/`trace_log` 执行 TRUNCATE 后，CPU 从 100% 降至 **6%**，合并/mutation 队列清零。
- 终态：clickhouse 6%、gnome-shell 0.2%、Xorg 0%、Clash GUI 0.6%（窗口最小化），PSI cpu some avg10 从 93% 降至 5.6%。

## 补充（2026-12-17 二次回归：内存 limit 偏小导致后台合并 OOM 死循环）

- 日志降载 + 配置级 TTL 部署后，CPU 一度回到 5~7%，随后又回升 70~100%。
- 线程级定位：`MergeMutate` 54.5%、`text_log` 每 3 分钟 266 条 Error，内容为
  `Memory limit (total) exceeded: would use 3.60 GiB ... maximum: 3.60 GiB`。
- 根因：容器 limit 4GiB × `max_server_memory_usage_to_ram_ratio` 默认 0.9 = 3.6GiB，
  后台合并一次需 3.6GiB+ → OOM → 重试 → 再 OOM 的死循环。
- **错误尝试已回滚**：曾把 limits.memory 提到 8Gi，但 namespace LimitRange
  `hci-obs-container-limits` 的 `max.memory=4Gi` 拒绝创建 Pod（
  `forbidden: maximum memory usage per Container is 4Gi, but limit is 8Gi`），
  服务中断。所谓"8Gi 后 CPU 回落"是旧进程退出后新 Pod 未起来的假象。
  已回滚到 4Gi。
- 4Gi 内根治 OOM 的正确方向：减少后台并发合并数（background_pool_size）
  或让大合并落盘（max_bytes_before_external_sort），而非提高 limit。
- **最终止血（2026-12-17 01:57）**：OOM 的真实根因不是数据量（metric_log 仅 4MB），
  而是 1000+ 个 level 36~97 的深层 part 反复合并失败（`202612_1_1096_36` 表示
  合并了 1096 个源 part）。直接 TRUNCATE system.metric_log + asynchronous_metric_log
  （纯系统监控数据）后，CPU 70%→4%、Error 停止、合并队列归零。
- chart 固化：ConfigMap 的 zz-log-level.xml 增加 background_pool_size=4、
  background_merges_mutations_concurrency_ratio=1，降低并发合并数，
  防止再次堆积深层 part。注意 system.settings 显示的是 query 级默认值，
  server 级值需看 /var/lib/clickhouse/preprocessed_configs/config.xml。
- 注意：判断「当前是否仍在 OOM」必须看 Error 的最新时间戳是否随时间推进，
  不能只看条数（历史日志会干扰统计）。

## 遗留

- `langfuse-minio` ImagePullBackOff 已 34 天，`langfuse-server` 持续 S3 上传失败（ECONNREFUSED）；Langfuse 追踪链路事实上不可用，是否修复或整体下线待决策。
- 单节点 k3s + local-path PVC 无法把 ClickHouse 调度迁出本机；若未来要求物理隔离，需先加节点并改共享存储。