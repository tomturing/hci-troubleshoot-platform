# DSH（DeepSeek Harness）Web UI 容器镜像
#
# 上游项目：https://github.com/deepseek-ai/deepseek-harness
# 版本锁定：0.2.1-rc.3。上游处于 developer preview 且明确声明会有破坏性变更，
# 升级版本必须单独评审，不可跟随 latest。
#
# 三条上游契约约束（改动前请先阅读
# docs/solution/events/2026-10-22-DSH诊断集成.md）：
#   1. 监听地址：上游在配置加载期直接拒绝 0.0.0.0 等 unspecified address，
#      因此本镜像把 dsh 固定绑定在 127.0.0.1:3080，只对本 Pod 内的
#      nginx sidecar 开放，对外暴露完全由 sidecar 承担。
#   2. 鉴权：上游无匿名模式，每次进程启动会生成随机的 launch token 并打印
#      形如 `dsh web: https://<host>/dsh/?token=<t>` 的启动行。entrypoint
#      负责抓取该 token 写入 /run/dsh/token，供 sidecar 的
#      /__internal/token 接口读取。
#   3. 就绪信号：该启动行由上游在 Loader 树就绪后才打印，是官方的
#      readiness 信号，因此可作为抓取 token 的同步点。
ARG DSH_VERSION=0.2.1-rc.3
# DSH plugin manager 通过 pnpm 管理 profile bundle，版本固定避免 CLI 行为漂移。
ARG PNPM_VERSION=10.33.4
# Compose 本地通过 build args 覆盖为 npmmirror；CI/直接 docker build 默认使用官方源。
ARG NPM_REGISTRY=https://registry.npmjs.org

# 插件源码在镜像构建期完成依赖安装、测试和编译，最终镜像只保留 npm 可安装文件。
# Compose 本地使用同一份源码目录；两种形态共享 dsh/plugin-manifest.json，避免插件组合漂移。
FROM node:24.9.0-bookworm-slim AS plugin-builder
ARG PNPM_VERSION
ARG NPM_REGISTRY
RUN npm install -g --registry="${NPM_REGISTRY}" "pnpm@${PNPM_VERSION}" \
    && npm cache clean --force
WORKDIR /workspace
COPY dsh/plugin-manifest.json dsh/plugin-manifest.json
COPY scripts/dsh/manage-plugins.mjs scripts/dsh/manage-plugins.mjs
COPY dsh/dsh_v1_plugins dsh/dsh_v1_plugins
COPY dsh/dsh_v2_plugins dsh/dsh_v2_plugins
RUN --mount=type=cache,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store \
    && npm_config_registry="${NPM_REGISTRY}" node scripts/dsh/manage-plugins.mjs materialize --output /plugin-runtime

# v2 的 WeKnora bundle 要求 Node >=24.9；当前 DSH-V2 实例只通过环境 values 装配
# WeKnora 插件组合。
FROM node:24.9.0-bookworm-slim
ARG DSH_VERSION
ARG PNPM_VERSION
ARG NPM_REGISTRY
ARG DEBIAN_MIRROR=deb.debian.org

# 使用 Debian/glibc 支持 Linux x86_64/amd64 运行；当前 DSH 版本还包含 ARM64
# 不完整的原生 binding，生产目标固定为 Linux x86/amd64；npm registry 由 Compose 控制。
RUN npm install -g --registry="${NPM_REGISTRY}" "@deepseek-ai/dsh@${DSH_VERSION}" \
    && npm cache clean --force

# 为 workflow 提供同轮次继承 provider；原有 fork 语义保留，普通实例与 DSH-V2 实例都可选用。
COPY dsh/patch-inflight-fork.mjs /tmp/patch-inflight-fork.mjs
RUN node /tmp/patch-inflight-fork.mjs && rm /tmp/patch-inflight-fork.mjs

# DSH 0.2.1-rc.3 的工作区文件浏览器按真实路径拒绝工作区内软链接；
# 离线实例的 logs 等目录是有意建立的软链接，构建期回灌兼容补丁后保留安全边界。
COPY dsh/patch-workspace-files.mjs /tmp/patch-workspace-files.mjs
RUN node /tmp/patch-workspace-files.mjs && rm /tmp/patch-workspace-files.mjs

# 单独成层：DSH 版本不变时，安装 pnpm 的调整不会重新下载 DSH 的完整依赖树。
RUN npm install -g --registry="${NPM_REGISTRY}" "pnpm@${PNPM_VERSION}" \
    && npm cache clean --force

# ai-troubleshoot 技能的脚本只用 python3 标准库，不装 pip 包；flock 来自基础镜像自带的 util-linux。
# openssh-client 供官方 @deepseek-ai/dsh-ssh 跨区长连接复用使用（默认不启用）。
# 单独成层放在 pnpm 之后，DSH 与 pnpm 版本不变时技能依赖调整不会重装上面两层。
RUN sed -i "s|deb.debian.org|${DEBIAN_MIRROR}|g" /etc/apt/sources.list.d/debian.sources \
    && DEBIAN_FRONTEND=noninteractive apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends python3 python3-venv openssh-client tshark \
    && rm -rf /var/lib/apt/lists/* \
    && python3 --version \
    && ssh -V

# 离线抓包与 Windows 转储使用仓库内固定源码及 vendor 依赖。
COPY dsh/offline-tools/windump-linux/tools.lock.json /app/tools.lock.json
COPY dsh/offline-tools/windump-linux/vendor /app/vendor
COPY dsh/offline-tools/windump-linux/scripts/install_tools.py /app/scripts/install_tools.py
RUN python3 /app/scripts/install_tools.py \
    && python3 -m venv /opt/windump-venv \
    && /opt/windump-venv/bin/pip install --no-index --find-links=/app/vendor volatility3==2.28.2 pefile==2024.8.26 \
    && rm -rf /app/vendor
COPY dsh/offline-tools/windump-linux/windump /opt/dsh-offline-tools/windump-linux/windump

# EVTX、ETL 与 ProcMon XML 使用仓库内固定的纯 Python wheel，构建期校验后离线安装。
COPY dsh/offline-tools/windows-log-tools/tools.lock.json /app/windows-log-tools-build/tools.lock.json
COPY dsh/offline-tools/windows-log-tools/vendor /app/windows-log-tools-build/vendor
COPY dsh/offline-tools/windows-log-tools/scripts/install_tools.py /app/windows-log-tools-build/scripts/install_tools.py
RUN python3 /app/windows-log-tools-build/scripts/install_tools.py \
    && python3 -m venv /opt/windows-log-venv \
    && /opt/windows-log-venv/bin/pip install --no-index --find-links=/app/windows-log-tools-build/vendor \
        python-evtx==0.8.0 hexdump==3.3 etl-parser==1.0.1 construct==2.10.70 \
    && rm -rf /app/windows-log-tools-build
COPY dsh/offline-tools/windows-log-tools/windows_log_tools /opt/dsh-offline-tools/windows-log-tools/windows_log_tools

# 预装官方 SSH 远端执行插件家族（与 DSH_VERSION 精确对齐），保证只读容器运行期零联网下载。
RUN mkdir -p /opt/dsh-ssh-runtime \
    && npm install --prefix /opt/dsh-ssh-runtime --registry="${NPM_REGISTRY}" --no-audit --no-fund --omit=dev \
        "@deepseek-ai/dsh-ssh@${DSH_VERSION}" \
        "@deepseek-ai/dsh-fs-ssh@${DSH_VERSION}" \
        "@deepseek-ai/dsh-subprocess-ssh@${DSH_VERSION}" \
        "@deepseek-ai/dsh-sandbox-ssh@${DSH_VERSION}" \
    && npm cache clean --force

# 当 /tmp/dsh-ssh/config 存在且未显式传入 -F 时，自动为 @deepseek-ai/dsh-ssh 注入 -F /tmp/dsh-ssh/config
RUN printf '%s\n' \
    '#!/bin/sh' \
    'if [ -f /tmp/dsh-ssh/config ]; then' \
    '  has_f=false' \
    '  for a in "$@"; do case "$a" in -F|-F*) has_f=true; break ;; esac; done' \
    '  if [ "$has_f" = "false" ]; then exec /usr/bin/ssh -F /tmp/dsh-ssh/config "$@"; fi' \
    'fi' \
    'exec /usr/bin/ssh "$@"' \
    > /usr/local/bin/ssh && chmod 755 /usr/local/bin/ssh

# 预建可写目录；运行时由 emptyDir / PVC 覆盖挂载
RUN mkdir -p /work /home/dsh /run/dsh \
    && chown -R node:node /work /home/dsh /run/dsh

# 注意：CI 的构建上下文是仓库根目录（matrix.context = "."），
# 不是本文件所在目录，因此路径必须带 dsh/ 前缀。
COPY dsh/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
COPY dsh/heap-diagnostics.cjs /opt/dsh-heap-diagnostics.cjs
COPY dsh/docker-compose-entrypoint.sh /usr/local/bin/docker-compose-entrypoint.sh
# 插件以固定目录进入镜像。版本由镜像 tag 和目录内 package.json/.plugin-digest
# 共同标识，Helm/环境仓无需再随每个插件版本改 tgz 文件名。
COPY --from=plugin-builder /plugin-runtime /opt/dsh-plugins
# 技能种子与诊断实例私有全局指令：只在镜像里放一份，启动时由 entrypoint 按
# DSH_SEED_SKILLS / DSH_SEED_GLOBAL_INSTRUCTIONS 播种到 <DSH_HOME>。诊断与离线实例
# 共用本镜像，离线实例不设置这两个变量，因此不会拿到技能（见 dsh/skills/README.md）。
# 只复制技能目录本身，不带组装脚本与说明。
COPY dsh/skills/ai-troubleshoot /opt/dsh-skills/ai-troubleshoot
# 技能管理服务：只带运行时脚本，不带测试与组装工具。它只监听 127.0.0.1，
# 由 entrypoint 以子进程方式拉起，经 dsh-proxy 的 /__internal/skills/ 暴露给集群。
COPY dsh/skills/admin/server.mjs /opt/dsh-skill-admin/server.mjs
COPY dsh/agent-instructions /opt/dsh-agent-instructions
# 普通 DSH 的默认 cockpit 规则包。运行时只读使用，具体会话通过软链接挂入自己的工作区。
COPY dsh/dsh_cockpit-rules/dsh_v1_cockpit-rule /opt/dsh-rules/v1
COPY dsh/dsh_cockpit-rules/hci-diagnosis-1.6.0 /opt/dsh-rules/v2/hci-diagnosis/1.6.0
RUN chmod 0755 /usr/local/bin/docker-entrypoint.sh /usr/local/bin/docker-compose-entrypoint.sh

# 固定以非 root 身份运行（node 官方镜像自带 node:node = 1000:1000）
USER 1000:1000

ENV HOME=/home/dsh
ENV DSH_PORT=3080
ENV DSH_PUBLIC_URL=http://127.0.0.1:3080/
ENV DSH_TRUSTED_HOST=localhost
# 原生 addon 缓存可能跨架构/Node ABI 复用旧文件；容器启动时禁用该缓存，
# 避免 ARM/AMD64 或镜像升级后的旧 binding 被误加载。
ENV NARB_DISABLE_NATIVE_CACHE=1

WORKDIR /work

# 3080 仅本 Pod 内可达；对外端口 8080 由 nginx sidecar 承载
EXPOSE 3080

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
