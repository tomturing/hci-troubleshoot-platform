---
status: active
category: deploy
audience: operator
last_updated: 2026-12-02
owner: team
---

# Shell / Makefile / CI 脚本避坑

## PIT-001：here-doc 在 shell 函数内失效

`<<'EOF'` 在某些 shell 函数上下文中需要注意缩进，使用 `<<-'EOF'` 允许 tab 缩进。

## PIT-002：nohup 后台命令的输出重定向

```bash
# 错误：输出混入终端
nohup long-cmd &

# 正确：明确重定向
nohup long-cmd > /tmp/cmd.log 2>&1 &
echo "PID=$!"
```

## D-012：GitHub Actions 无路径过滤时，局部变更 PR 触发全套 CI（>10min）

**现象**：只改了 2 个 Helm YAML 文件的 PR（如 PR #506），CI 运行超过 10 分钟，全套 Job 全部触发。

**根因（5 个叠加）**：
1. `ci.yml` 所有 Job 无 `paths` 过滤，每次 PR 全量触发
2. `uv sync --group dev` 在 4 个 Job 各跑一次，`astral-sh/setup-uv` 未开启 `enable-cache`，无缓存每次 ~3min
3. `pnpm install` 在 2 个 Job 各跑一次，无 pnpm store cache，无缓存每次 ~5min
4. `unit-tests` 的 `needs` 错误包含 `frontend-build`，Python 单测被迫等待前端构建完成（Critical Path 浪费 ~10min）
5. `helm-validate` 每次从 GitHub Release 重新下载 helm-unittest 插件

**三档修复方案（详见 `docs/deploy/events/2026-07-09-CI检查超时分析与优化方案.md`）**：

```yaml
# 档位 A（立即可用）：开启缓存
# 1. uv 缓存
- uses: astral-sh/setup-uv@v3
  with:
    enable-cache: true
    cache-dependency-glob: "uv.lock"

# 2. pnpm store cache（frontend Job 中 install 前插入）
- uses: actions/cache@v4
  with:
    path: ~/.local/share/pnpm/store
    key: ${{ runner.os }}-pnpm-${{ hashFiles('frontend/pnpm-lock.yaml') }}

# 3. helm-unittest 插件 cache（helm-validate Job 中 curl 前插入）
- uses: actions/cache@v4
  with:
    path: ~/.local/share/helm/plugins
    key: helm-unittest-v0.4.4
```

```yaml
# 档位 B（中期）：去掉 unit-tests 对 frontend 的无效依赖
unit-tests:
  needs: [lint, helm-validate, probe-alignment]  # 删除 frontend-build, frontend-unit-test
```

```yaml
# 档位 C（彻底解决）：dorny/paths-filter@v3 路径过滤
# push main 时仍强制全跑；仅 PR 事件生效路径过滤
lint:
  needs: [changes]
  if: github.event_name != 'pull_request' || needs.changes.outputs.backend == 'true'
helm-validate:
  needs: [changes]
  if: github.event_name != 'pull_request' || needs.changes.outputs.helm == 'true'
```

## D-016：`pipefail` 与 `grep -q` 组合导致生产者 SIGPIPE 假失败

**触发场景**：脚本启用 `set -euo pipefail`，再用 `producer | grep -q pattern` 验证长列表中是否存在目标。典型生产者包括 `k3s ctr images ls`、`kubectl get ...` 和输出量较大的 CLI。

**症状**：目标明明存在，`grep -q` 单独判断也能匹配，但 `if producer | grep -q ...; then` 却进入失败分支；本次实例表现为 containerd 导入命令成功后，脚本误报“未找到该镜像”。

**根因**：`grep -q` 找到首个匹配后会立即退出并关闭管道。生产者继续写入时收到 SIGPIPE，返回非零；`pipefail` 让整个 pipeline 采用该非零状态，因此条件被判为失败。列表越长，越容易复现。

**正确做法**：先完整读取生产者结果，再对已读取的字符串匹配，使生产者不会被提前关闭：

```bash
image_refs="$(k3s ctr images ls -q)"
if grep -Eq '(^|/)hci-api-gateway:dev-local$' <<< "$image_refs"; then
  echo "镜像存在"
fi
```

也可以使用会消费完整输入且显式管理退出码的 `awk`，但不要仅通过去掉 `pipefail` 隐藏其他真实失败。

**预防检查**：审查启用 `pipefail` 的 Shell 时，搜索 `| grep -q`；如果左侧可能输出多行或持续流式输出，改成“先捕获、后匹配”。2026-07-27 dev K3s 镜像导入验收已据此修复 `scripts/ops/k3s-build.sh`。

## D-023：main push 事件缺失导致镜像未晋级

**触发场景**：PR 检查全部通过，ArgoCD 也显示 `Synced/Healthy`，但环境仍运行合并前镜像。

**根因**：PR 检查只验证代码；镜像构建与环境仓库更新依赖 `main` 的 `push` 事件。如果 GitHub Actions 故障导致该事件没有生成 CI 运行，`hci-platform-env` 的 values 不会变化，ArgoCD 只会忠实部署旧 Desired State。

**正确做法**：

1. `workflow_dispatch` 默认只构建，不写环境仓库；
2. 只有显式选择 `promote_target=dev|staging|both` 才允许晋级；
3. 手动晋级必须从 `main` 分支触发，禁止 feature SHA 进入环境仓库；
4. 晋级前后逐服务核验 `image.tag`，并将 source SHA、镜像 tag、环境仓库提交写入 Actions Summary；
5. 发布成功后仍需核验 ArgoCD Desired/Live State、Pod 镜像 digest 和容器源码，不能只看 Job 绿色。

**不要采用**：把所有 `workflow_dispatch` 都当作发布，或让 ArgoCD 直接追踪应用代码仓库。前者会误发布未合并代码，后者会破坏环境仓库的审批、回滚和审计边界。

## D-026：Actions job 展示名漂移导致服务重复补偿发布

**触发场景**：发布基线解析器通过 GitHub Jobs API 的 `name` 判断某服务是否完成构建或晋级，随后 workflow 重构只修改了 job 展示名，没有同步解析器与测试。

**症状**：服务基线永久缺失；任意无关 `main` push 都把该服务加入补偿构建矩阵；每次构建产生新 digest 和新 promotion PR，形成 PR 风暴。单纯合并其中一个 digest PR 不能结束循环。

**根因**：把面向人的可变文案当成机器协议，同时没有跨文件契约测试。进一步地，如果用“PR 已创建”冒充“环境已部署”，即使名称修复也会污染发布状态。

**正确做法**：

1. Jobs API 必须使用明确标注为稳定协议的机器名，并通过测试直接读取 workflow 校验一致性；
2. 分开记录制品已构建、晋级请求已持久化、ArgoCD 已部署三个状态；
3. 服务级基线按各自 job 结果恢复；缺失服务基线必须回退到全局发布基线比较实际构建输入，不能要求无关矩阵服务和整轮 workflow 同时成功，也不能把未知状态无条件扩散成全量重建；
4. promotion 幂等键使用 `service+environment`，新制品更新同一候选并关闭旧候选；
5. 无关路径变化不得触发服务构建，构建输入选择必须有负向回归测试。

**参考案例**：2026-08-18 hci-sim 的旧 `校验 hci-sim immutable GitOps digest` 名称与新自动钉入 job 不一致，导致 #813、#814、#816 连续生成。

## D-028：CI 的 compose 隐式构建不继承 build-push 的镜像源参数，海外 Runner 撞 apk 404

**触发场景**：`Dockerfile.migrations` 用 `ARG MIRROR_MODE=on` 把 Alpine 源换成 `mirrors.aliyun.com`（服务国内本地开发）。
`ci.yml` 的 build-push-action 显式传 `MIRROR_MODE=off` 走官方源，但 integration-tests 的「准备诊断样例 PostgreSQL」
走 `make db-sync → docker compose up db-migrate` **隐式构建**，而 compose 未声明 build args。

**症状**：main push CI 的 integration-tests 稳定失败 `ERROR: ca-certificates-bundle-<ver>: HTTP 404: Not Found`
（`RUN apk upgrade --no-cache` 退出码 1）；同一 commit 连续 3 次重跑均复现，而 `curl` 官方源与阿里云源该包都返回 200
——说明不是包真的缺失，而是海外 Runner 命中阿里云 CDN 边缘节点的陈旧索引。后续镜像构建与晋级全部被跳过。

**根因**：同一个 Dockerfile 的构建参数在两条 CI 路径上不同源。Dockerfile 的 ARG 默认值服务本地开发，
CI 不能依赖它；只给 build-push-action 传参，漏掉 compose 隐式构建路径，就会让「一次偶发的镜像源同步滞后」
变成整条 main 流水线的稳定红灯。

**正确做法**：

1. compose 里凡**会被 CI 隐式构建**的 `build:` 都显式声明 `args`（如 `MIRROR_MODE: ${MIRROR_MODE:-on}`），本地默认行为不变；
   仅由 build-push-action 构建的服务当前不必重复声明，但一旦被 compose 构建就必须补；
2. CI 里显式传与 build-push-action 一致的值（`env: MIRROR_MODE: "off"`），不依赖 ARG 默认；
3. 排查时先区分「包真缺失」与「镜像源边缘陈旧」：直接 `curl -o /dev/null -w '%{http_code}'` 对照官方源与镜像源，
   两者都 200 而 CI 仍 404，就是构建路径用了非预期源；
4. `apk upgrade` 让构建依赖上游「最新包」，天然不可复现——要彻底消除需改为固定基础镜像 digest + 定期更新，
   本轮只做路径同源修复。

**参考案例**：2026-10-21 #1181 合并后 main CI 连续 3 次红，根因即 compose 路径未传 `MIRROR_MODE=off`。

## D-029：arm64 宿主机 + 单架构镜像，Compose 在 manifest 解析阶段直接失败

**触发场景**：Apple Silicon（arm64）本机跑 `make weknora-up`。七个服务里只有自建前缀版 UI 镜像
（`ghcr.io/.../weknora-ui`，CI 单平台构建）的 manifest list 只有 `linux/amd64`；
app / docreader / postgres / redis / neo4j / minio 都有 arm64 变体。

**症状**：整条 `docker compose up -d` 在任何容器创建之前就退出：

```
✘ Image ghcr.io/.../weknora-ui:v0.9.0  Error no matching manifest for linux/arm64/v8
Error response from daemon: no matching manifest for linux/arm64/v8 in the manifest list entries
```

伴随同一批镜像显示 `Interrupted` / `No such image`——那只是 Compose 因首个失败取消其余拉取的连带输出，
不是这些镜像缺失，不要去排查它们。

**根因**：Compose 默认按宿主平台解析 manifest。单架构镜像没有 arm64 条目时，Docker 不会自动回落到
amd64 模拟，必须在服务里显式声明 `platform:`（相当于 `docker pull --platform linux/amd64`）。

**正确做法**：

1. 对已确认单架构的服务显式写 `platform: ${..._PLATFORM:-linux/amd64}`，用变量兜底以便换成原生镜像；
2. 先确认失败范围再决定钉平台：`docker pull --platform linux/arm64 <镜像>` 能成功就说明有 arm64 变体，
   不要顺手给整栈都钉 amd64（Postgres/Neo4j 跑模拟层会明显变慢）；
3. 官方 multi-arch 镜像（redis/neo4j/minio 等）钉了 amd64 反而丢掉原生性能；
4. 想彻底免掉模拟层，就本地按同一 Dockerfile 构建 arm64 镜像（本项目 UI 的基础镜像
   `wechatopenai/weknora-ui` 本身有 arm64），再把 `..._IMAGE`/`..._PLATFORM` 指过去。

**参考案例**：2026-11-23 本机 `make weknora-up` 首次执行即因该单架构 UI 镜像整体中断。

## D-030：Compose healthcheck 里 `-p '$${VAR}'` 的单引号会阻断变量展开，容器恒定 unhealthy

**触发场景**：`deploy/docker/docker-compose.weknora.yml` 里 redis / neo4j 的健康检查需要在
`CMD-SHELL` 里用容器环境变量传密码。

**症状**：两个容器本身 `Up` 且服务正常（手工 `docker exec` 里 `redis-cli -a "$REDIS_PASSWORD" ping`
返回 `PONG`、`cypher-shell` 也能登录），但 `docker inspect` 的健康检查输出恒定是：

```
AUTH failed: WRONGPASS invalid username-password pair or user is disabled.
42NFF: syntax error or access rule violation - permission/access denied.
```

随后 `dependency failed to start: container ... is unhealthy`，依赖它的 app / frontend 根本不启动，
表象容易被误读成「密码配错了」。

**根因**：`$$` 在 Compose 里只负责转义成 `$`，写成 `-p '$${NEO4J_PASSWORD}'` 落进容器就是
`-p '${NEO4J_PASSWORD}'`；`CMD-SHELL` 走 `sh -c`，**单引号内的变量不展开**，客户端实际用字面量
`${NEO4J_PASSWORD}` 去认证。同一文件的 redis 与 neo4j 两处都犯了，所以修了一个还会撞下一个。

**正确做法**：

1. 变量必须放在双引号里：`test: ["CMD-SHELL", "redis-cli --no-auth-warning -a \"$${REDIS_PASSWORD}\" ping | grep -q PONG"]`；
2. 排查顺序：先 `docker inspect <c> --format '{{json .State.Health}}'` 看真实退出码与输出，
   再在容器内用同样的命令手工复现——手工能过、healthcheck 不能过，基本就是引号/展开问题；
3. `AUTH failed` 不必然是密码错：把 `-a` 参数换成变量引用形式比对，能立刻区分「值传错」与「根本没展开」。

**参考案例**：2026-11-23 `make weknora-up` 连续两轮分别卡在 redis、neo4j 的 `unhealthy`。

## D-031：本地 `file:` 依赖摘要变化后，仅 `pnpm add` 不会刷新 profile 中的 node_modules

**触发场景**：DSH 入口用 `.plugin-digest` 判断固定源码目录与持久化 profile 是否一致；源码内容变化但依赖 specifier 仍是同一个 `file:/opt/dsh-plugins/...` 时，入口仍调用 `dsh plugin add <同一路径>`。

**症状**：容器 stdout 显示 `installing profile plugin` 且 pnpm 解析到新版本，但 profile 内 `node_modules/<name>/package.json` 与 `.plugin-digest` 仍是旧内容；重启不生效，新插件逻辑始终不出现。plugin-manager 的 `pnpm.log` 为空，进一步误导为“没有安装动作”。

**根因**：`dsh plugin` 只是把参数转发给 pnpm。pnpm 看到 specifier 与 lockfile 已存在，认定依赖已满足，不会重新物化同 specifier 的本地目录；摘要检查虽然正确触发了 pending，但普通 `add` 不足以替换已有目录。

**正确做法**：摘要不一致时先 `dsh plugin remove <包名>` 再 `dsh plugin add <同一路径>`，并在 add 后重新读取 installed `.plugin-digest` 与源码摘要比对；不一致直接 fail loud。禁止只看 stdout 的 pnpm 解析行就认定安装成功。

**参考案例**：2026-12-02 `session-bi` 0.2.1→0.2.2 与 `hci-weknora-diagnosis-bundle` 0.3.1→0.3.2 升级后，profile 内仍是旧版本，源码摘要与 installed 摘要不一致。

## D-032：本地只跑 `pnpm run build` 不刷新 `.plugin-digest`，Compose 挂载源码目录时插件更新被跳过安装

**触发场景**：Compose 把 `dsh/dsh_v2_plugins` 以只读 bind mount 覆盖 `/opt/dsh-plugins/v2`（与镜像内目录同路径），入口脚本用 `.plugin-digest` 比对「挂载源码 vs 持久化 profile 中的已安装副本」决定是否重装。开发者在本地只执行 `pnpm run build` 更新了 `dist/`，但 `.plugin-digest` 仍停留在上一次 `manage-plugins.mjs` 构建时写入的值。

**症状**：镜像已重建、容器也已 `down/up` 重建，日志却打印 `profile bundle 已全部满足，跳过插件安装`；镜像内 `/opt/dsh-plugins/.../dist` 含新代码，但持久化 profile 内 `node_modules/<name>/dist` 仍是旧代码，浏览器里插件 Web 面板新功能不出现。与 D-031 的区别：D-031 是摘要已变化但 `add` 不刷新 node_modules；本条是摘要压根没变化，根本不进入安装流程。

**根因**：`.plugin-digest` 由 `scripts/dsh/manage-plugins.mjs` 在构建后按当次打包内容计算写入；`pnpm run build` 只产出 `dist/`，不重写摘要文件。挂载源码目录的旧摘要与 profile 中已安装副本的旧摘要相等，入口脚本判定「无变化」跳过重装，profile 持续使用旧插件。

**正确做法**：插件源码变更后执行 `node scripts/dsh/manage-plugins.mjs build <plugin-id>`（内部完成 install/check/build 并按新产物重写 `.plugin-digest`），再重启对应 DSH 容器，让入口脚本检测到摘要差异走 remove + add 强制重装。验收判据：容器日志出现 `digest 已变化，移除旧插件` 且 installed `.plugin-digest` 与源码一致，而不是只看「跳过插件安装」日志。

**参考案例**：2026-12-03 `session-bi` 0.2.4/0.2.5（BI 面板刷新与运营弹窗改造）本地 `pnpm run check` 构建后，Compose 环境 `down/build/up` 全套执行仍加载旧面板；重算摘要并 `restart dsh-offline` 后恢复。
