# 2026-12-16 Langfuse MinIO 镜像拉取失败 34 天修复

## 现象

`hci-observability/langfuse-minio` 自 2026-11-12 起 `ImagePullBackOff`，34 天内重试 21 万次：

```
Back-off pulling image "minio/minio:latest": ErrImagePull:
  failed to copy: Get "https://mirror.ccs.tencentyun.com/v2/minio/minio/manifests/sha256:8996e3b1...?ns=docker.io": EOF
```

连带影响：`langfuse-server` 上传事件到 S3 报 `connect ECONNREFUSED 10.43.235.254:9000` / `Failed to upload JSON to S3`（最后一次业务日志停在 2026-12-03，说明近期已无新流量，但链路事实不可用）。

## 根因（第一性原理拆解）

1. **镜像 tag 不稳定**：`minio/minio:latest` 指向可变 manifest sha256，每次拉取都要重新获取。
2. **镜像源劫持不可达**：docker.io 请求被解析到 `mirror.ccs.tencentyun.com`，实测 `curl https://mirror.ccs.tencentyun.com/v2/` 返回 **000**（连接失败），而 `docker.io/v2/` 返回 302、`registry-1.docker.io/v2/` 返回 401（均正常）。
3. **不是依赖整体故障**：PostgreSQL（hci-staging/postgres-0，langfuse 库 13 个组织）、Redis（redis-0）、ClickHouse（本轮已修）均健康；PVC `langfuse-minio-data` 正常 Bound。

## 修法

- `values.yaml`：`langfuse.minio.image` 改为 **`pgsty/minio:RELEASE.2026-08-04T00-00-00Z`**——同一宿主机 `hci-weknora` 命名空间同款镜像已连续运行 23 天，固定版本不走 latest，已验证可拉取。
- `langfuse.yaml`：启动参数对齐 weknora 可用写法，加 `exec` 让 minio 成为 PID 1（信号转发正确）。

## 验证与注意事项

- `helm lint` / `helm template` 通过，渲染产物确认镜像与 args。
- 直接用 `kubectl set image` / `kubectl patch` 的临时改动**会被 ArgoCD selfHeal 立即回滚**（实测 deployment 镜像回到 `minio/minio:latest`），因此必须走 chart + PR。
- `fix-langfuse-config.sh` / `verify-langfuse-config.sh`（env 仓）是**清空数据库**的危险脚本且硬编码了早已不存在的旧 Pod 名，本次未使用。

## 遗留

- Langfuse 业务数据最后写入 2026-11-11，恢复后是否仍有使用需求待确认；若无人使用，可考虑整体下线以释放资源。
