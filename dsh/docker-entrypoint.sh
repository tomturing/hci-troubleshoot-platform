#!/bin/sh
#
# DSH 容器入口脚本
#
# 职责：
#   1. 以 loopback 绑定启动 `dsh --profile web`，对外访问交给同 Pod 的 nginx sidecar；
#   2. 从 dsh 的 stdout 抓取形如 `dsh web: <url>?token=<t>` 的启动行，把其中的
#      launch token 原子写入 /run/dsh/token，供 sidecar 的 /__internal/token 读取；
#   3. 把 dsh 的 stdout/stderr 持续透传到容器日志，保证 kubectl logs 可见。
#
# 环境变量（由 Helm Chart / Docker Compose 注入）：
#   DSH_PORT          dsh 监听端口，默认 3080
#   DSH_PUBLIC_URL    对外根地址，形如 https://acli.sangfor.com.cn/dsh/
#   DSH_TRUSTED_HOST  上游 Host/Origin 白名单，形如 acli.sangfor.com.cn
#   DSH_PROFILE       profile 名，默认 web
#   DSH_PROFILE_PATCH_SOURCE
#                     可选的只读插件 patch 文件；与 LLM patch 合并后作为 --patch
#   DSH_LLM_ENABLED   true 或存在任一 DSH_LLM_* 配置时，从下列变量生成 LLM patch
#   DSH_LLM_PROVIDER_ID / DSH_LLM_API / DSH_LLM_BASE_URL / DSH_LLM_MODEL
#   DSH_LLM_API_KEY_ENV / DSH_LLM_DISABLE_THINKING
#                     LLM patch 参数，来自 dsh-llm-credentials Secret
#   DSH_PLUGIN_PACKAGES
#                     以空格分隔的 npm bundle 包（可带版本），启动前通过
#                     `dsh plugin --profile web add` 安装到 profile
#   DSH_SEED_SKILLS  以空格分隔的技能名，启动前从镜像 /opt/dsh-skills 播种到
#                     <DSH_HOME>/skills/<name>（目标已存在则保留现场版本）
#   DSH_SEED_GLOBAL_INSTRUCTIONS
#                     true 时把镜像内的全局指令覆盖写入 <DSH_HOME>/AGENTS.md
#   DSH_HEAP_SNAPSHOT_ON_TERM
#                     true（默认）时，收到 SIGTERM/SIGINT 前让 Node 写入一次堆快照；
#                     快照保存在 DSH_HOME/heap-snapshots，最多保留 3 份。
#
# 说明：token 只在抓取成功的那一刻写入一次。它每次进程启动都会变化，
# 因此消费方（api-gateway）每次请求都实时拉取，不缓存、不落盘到集群外。
set -eu

DSH_PORT="${DSH_PORT:-3080}"
DSH_PUBLIC_URL="${DSH_PUBLIC_URL:-http://127.0.0.1:${DSH_PORT}/}"
DSH_TRUSTED_HOST="${DSH_TRUSTED_HOST:-localhost}"
DSH_PROFILE="${DSH_PROFILE:-web}"
DSH_HOME="${DSH_HOME:-${HOME}/.dsh}"
# 技能管理服务是独立子进程，必须从环境变量拿到同一个 DSH_HOME，
# 否则它会退回 ~/.dsh 默认值，在 DSH_HOME 被覆盖时写到错误目录。
export DSH_HOME
TOKEN_DIR="${TOKEN_DIR:-/run/dsh}"
LOG_FILE="${TOKEN_DIR}/dsh.log"
TOKEN_FILE="${TOKEN_DIR}/token"
PROFILE_DIR="${DSH_HOME}/profiles/${DSH_PROFILE}"
HEAP_SNAPSHOT_ENABLED="${DSH_HEAP_SNAPSHOT_ON_TERM:-true}"
HEAP_SNAPSHOT_DIR="${DSH_HEAP_SNAPSHOT_DIR:-${DSH_HOME}/heap-snapshots}"
HEAP_SNAPSHOT_MAX_FILES="${DSH_HEAP_SNAPSHOT_MAX_FILES:-3}"
HEAP_SNAPSHOT_TIMEOUT_SECONDS="${DSH_HEAP_SNAPSHOT_TIMEOUT_SECONDS:-20}"
case "$HEAP_SNAPSHOT_TIMEOUT_SECONDS" in
    ''|*[!0-9]*) HEAP_SNAPSHOT_TIMEOUT_SECONDS=20 ;;
esac
if [ "${#HEAP_SNAPSHOT_TIMEOUT_SECONDS}" -gt 2 ]; then HEAP_SNAPSHOT_TIMEOUT_SECONDS=20; fi
if [ "$HEAP_SNAPSHOT_TIMEOUT_SECONDS" -gt 20 ] || [ "$HEAP_SNAPSHOT_TIMEOUT_SECONDS" -lt 1 ]; then
    HEAP_SNAPSHOT_TIMEOUT_SECONDS=20
fi
HEAP_DIAGNOSTICS_MODULE="${DSH_HEAP_DIAGNOSTICS_MODULE:-/opt/dsh-heap-diagnostics.cjs}"
TERMINATION_HANDLED=0

mkdir -p "$PROFILE_DIR"
# 只在规则键首次出现时播种融合版本，保留已经由 Session BI 管理的现场目录。
FUSION_RULE_SOURCE="/opt/dsh-rules/v2/hci-diagnosis/1.6.0"
RULE_PACKAGE_ROOT="${DSH_SESSION_BI_RULE_PACKAGE_ROOT:-${DSH_HOME}/session-bi/rule-packages}"
if [ -d "$FUSION_RULE_SOURCE" ] && [ ! -e "${RULE_PACKAGE_ROOT}/hci-diagnosis/1.6.0" ]; then
    mkdir -p "${RULE_PACKAGE_ROOT}/hci-diagnosis"
    cp -R "$FUSION_RULE_SOURCE" "${RULE_PACKAGE_ROOT}/hci-diagnosis/1.6.0"
fi
if [ "$HEAP_SNAPSHOT_ENABLED" = "true" ] || [ "$HEAP_SNAPSHOT_ENABLED" = "1" ]; then
    mkdir -p "$HEAP_SNAPSHOT_DIR"
fi

# 持久化 home 会保留上一次部署的 profile 依赖。镜像升级移除旧制品后，pnpm 解析
# 已不存在的 file: 目标会在插件安装阶段直接失败并触发 CrashLoop，因此启动前
# 清理失效依赖，并同步移除对应的 bundle 行。
PROFILE_PACKAGE="${PROFILE_DIR}/package.json"
if [ -f "$PROFILE_PACKAGE" ]; then
    PROFILE_PACKAGE="$PROFILE_PACKAGE" node <<'NODE'
const fs = require("fs");

const file = process.env.PROFILE_PACKAGE;
const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
const dependencies = manifest.dependencies || {};
const bundles = manifest.dsh?.profile?.bundles;
let changed = false;

for (const [name, spec] of Object.entries(dependencies)) {
  if (typeof spec !== "string" || !spec.startsWith("file:")) continue;
  const target = spec.slice("file:".length);
  if (fs.existsSync(target)) continue;
  console.warn(`[dsh-entrypoint] 清理失效的 profile 依赖 ${name} -> ${spec}`);
  delete dependencies[name];
  if (Array.isArray(bundles)) {
    const index = bundles.indexOf(name);
    if (index >= 0) bundles.splice(index, 1);
  }
  changed = true;
}

if (changed) {
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
}
NODE
fi

# 先安装 profile bundle，再写入用户 patch。`dsh plugin add` 会维护
# package.json 的 dependencies 与 dsh.profile.bundles，避免只写 patch 却因
# Node 无法解析插件包而在加载期失败。包名使用空格分隔，适配 scoped npm 包。
#
# 持久化 profile 在重启/滚动时通常已经装好同一批制品；此时不要再调用
# `dsh plugin add`：它会重新向 npm registry 解析整棵依赖树，在受限网络下
# 每个请求都可能超时，最终把启动探针拖到失败。先核对清单，全部满足则跳过。
# 按特性开关条件装配/清理混合执行路由器（默认关闭，确保深圳现网零侵入）
REMOTE_ROUTER_PKG="/opt/dsh-plugins/common/remote-ssh-router"
if [ "${DSH_MY_REMOTE_ENABLED:-false}" = "true" ] && [ -d "$REMOTE_ROUTER_PKG" ]; then
    case " ${DSH_PLUGIN_PACKAGES:-} " in
        *" file:${REMOTE_ROUTER_PKG} "*) ;;
        *) DSH_PLUGIN_PACKAGES="${DSH_PLUGIN_PACKAGES:+${DSH_PLUGIN_PACKAGES} }file:${REMOTE_ROUTER_PKG}" ;;
    esac
elif [ -f "${PROFILE_DIR}/package.json" ] && grep -q '"remote-ssh-router"' "${PROFILE_DIR}/package.json" 2>/dev/null; then
    echo "[dsh-entrypoint] DSH_MY_REMOTE_ENABLED 未开启，移除持久化 profile 中的 remote-ssh-router"
    dsh plugin --profile "$DSH_PROFILE" remove remote-ssh-router || true
fi

if [ -n "${DSH_PLUGIN_PACKAGES:-}" ]; then
    PENDING_PACKAGES="$(PROFILE_DIR="$PROFILE_DIR" DSH_PLUGIN_PACKAGES="$DSH_PLUGIN_PACKAGES" node <<'NODE'
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const profileDir = process.env.PROFILE_DIR;
const packages = (process.env.DSH_PLUGIN_PACKAGES || "").trim().split(/\s+/).filter(Boolean);

let manifest = {};
try {
  manifest = JSON.parse(fs.readFileSync(path.join(profileDir, "package.json"), "utf8"));
} catch {}
const dependencies = manifest.dependencies || {};
const bundles = manifest.dsh?.profile?.bundles || [];
const pending = [];

for (const pkg of packages) {
  const source = pkg.startsWith("file:") ? pkg.slice("file:".length) : pkg;
  let name = "";
  let sourceDigest = "";
  let acceptedSpecs = [];
  try {
    if (fs.statSync(source).isDirectory()) {
      name = JSON.parse(fs.readFileSync(path.join(source, "package.json"), "utf8")).name;
      sourceDigest = fs.readFileSync(path.join(source, ".plugin-digest"), "utf8").trim();
      acceptedSpecs = [`file:${source}`, `link:${source}`];
    } else if (source.endsWith(".tgz")) {
      const text = execFileSync("tar", ["-xOf", source, "package/package.json"], { encoding: "utf8" });
      name = JSON.parse(text).name;
      acceptedSpecs = [`file:${source}`];
    }
  } catch {
    pending.push(["", pkg, ""]);
    continue;
  }
  const installedRoot = path.join(profileDir, "node_modules", name);
  const installed = fs.existsSync(path.join(installedRoot, "package.json"));
  const dependencyMatches = acceptedSpecs.includes(dependencies[name]);
  if (!installed || !dependencyMatches || !bundles.includes(name)) {
    pending.push([name, pkg, ""]);
    continue;
  }
  if (sourceDigest) {
    let installedDigest = "";
    try {
      installedDigest = fs.readFileSync(path.join(installedRoot, ".plugin-digest"), "utf8").trim();
    } catch {}
    if (installedDigest !== sourceDigest) {
      pending.push([name, pkg, "force"]);
    }
  }
}

process.stdout.write(pending.map((item) => item.join("\t")).join("\n"));
NODE
)"
    if [ -z "$PENDING_PACKAGES" ]; then
        echo "[dsh-entrypoint] profile bundle 已全部满足，跳过插件安装"
    else
        # 真正需要安装时优先使用持久化 home 的 pnpm 缓存，减少对 registry 的依赖。
        export npm_config_prefer_offline=true
        printf '%s\n' "$PENDING_PACKAGES" | while IFS="$(printf '\t')" read -r PLUGIN_NAME PACKAGE FORCE; do
            [ -n "$PACKAGE" ] || continue
            if [ "$FORCE" = "force" ] && [ -n "$PLUGIN_NAME" ]; then
                # file: 依赖的 specifier 未变时，pnpm add 可能认定已安装而不刷新
                # node_modules；先 remove 再 add，确保摘要变化真正落到 profile。
                echo "[dsh-entrypoint] digest 已变化，移除旧插件: ${PLUGIN_NAME}"
                dsh plugin --profile "$DSH_PROFILE" remove "$PLUGIN_NAME"
            fi
            echo "[dsh-entrypoint] installing profile plugin: ${PACKAGE}"
            dsh plugin --profile "$DSH_PROFILE" add "$PACKAGE"

            # add 完成后再核对一次摘要，避免「日志显示安装成功但插件仍是旧内容」。
            SOURCE_DIR="${PACKAGE#file:}"
            if [ -n "$PLUGIN_NAME" ] && [ -f "$SOURCE_DIR/.plugin-digest" ]; then
                SOURCE_DIGEST="$(cat "$SOURCE_DIR/.plugin-digest")"
                INSTALLED_DIGEST="$(cat "$PROFILE_DIR/node_modules/$PLUGIN_NAME/.plugin-digest" 2>/dev/null || true)"
                if [ "$SOURCE_DIGEST" != "$INSTALLED_DIGEST" ]; then
                    echo "[dsh-entrypoint] ERROR: 插件 ${PLUGIN_NAME} 安装后摘要仍不匹配（source=${SOURCE_DIGEST} installed=${INSTALLED_DIGEST}）" >&2
                    exit 1
                fi
            fi
        done
    fi
fi

# ---- 技能种子与全局指令播种 ----
# 镜像里的 /opt/dsh-skills 是"种子"（首装来源与灾备副本），运行时目录 <DSH_HOME>/skills
# 才是 DSH 真正扫描的根（dsh-skill-filesystem 的 user-dsh 根）。两个开关都默认关闭：
# 诊断实例与离线实例共用本镜像，离线实例不设置变量就不会拿到技能。
#   DSH_SEED_SKILLS                空格分隔的技能名；为空不播种
#   DSH_SEED_GLOBAL_INSTRUCTIONS   true 时把镜像内的全局指令写入 <DSH_HOME>/AGENTS.md
SEED_SKILL_ROOT="${DSH_SEED_SKILL_ROOT:-/opt/dsh-skills}"
if [ -n "${DSH_SEED_SKILLS:-}" ]; then
    mkdir -p "${DSH_HOME}/skills"
    for SKILL_NAME in ${DSH_SEED_SKILLS}; do
        # 技能名会拼进目录路径，只允许 [A-Za-z0-9._-]，且不能是 . 或 ..
        case "${SKILL_NAME}" in
            .|..|*[!A-Za-z0-9._-]*)
                echo "[dsh-entrypoint] ERROR: 非法技能名: ${SKILL_NAME}" >&2
                exit 1
                ;;
        esac
        SKILL_SRC="${SEED_SKILL_ROOT}/${SKILL_NAME}"
        SKILL_DST="${DSH_HOME}/skills/${SKILL_NAME}"
        if [ ! -f "${SKILL_SRC}/SKILL.md" ]; then
            echo "[dsh-entrypoint] ERROR: 镜像内不存在技能: ${SKILL_SRC}" >&2
            exit 1
        fi
        if [ -e "${SKILL_DST}" ]; then
            # 技能目录支持热编辑（每次加载都重读文件），重启不得覆盖现场版本；
            # 要让镜像里的新版生效，删掉这份持久化目录再重启。
            echo "[dsh-entrypoint] 技能已存在，保留现场版本: ${SKILL_DST}"
        else
            # 先在 skills 根之外写临时目录再 mv：同一文件系统内 mv 是原子 rename，
            # watcher 不会看到半成品，也不会把临时目录误认成第二个技能。
            SKILL_TMP="${DSH_HOME}/.seed-${SKILL_NAME}.$$"
            rm -rf "${SKILL_TMP}"
            cp -R "${SKILL_SRC}" "${SKILL_TMP}" && mv "${SKILL_TMP}" "${SKILL_DST}" \
                || { echo "[dsh-entrypoint] ERROR: 技能播种失败: ${SKILL_NAME}" >&2; rm -rf "${SKILL_TMP}"; exit 1; }
            echo "[dsh-entrypoint] 已播种技能: ${SKILL_NAME} -> ${SKILL_DST}"
        fi
    done
fi
if [ "${DSH_SEED_GLOBAL_INSTRUCTIONS:-false}" = "true" ]; then
    # 该文件是部署基线而不是用户数据：每次启动都覆盖，保证与镜像版本一致。
    # 它在指令链里排在项目级诊断协议之前，内容只写"补充/例外"，不复制协议正文。
    INSTRUCTION_SRC="${DSH_GLOBAL_INSTRUCTIONS_SOURCE:-/opt/dsh-agent-instructions/AGENTS.md}"
    if [ ! -f "${INSTRUCTION_SRC}" ]; then
        echo "[dsh-entrypoint] ERROR: 全局指令源不存在: ${INSTRUCTION_SRC}" >&2
        exit 1
    fi
    mkdir -p "${DSH_HOME}"
    INSTRUCTION_TMP="${DSH_HOME}/AGENTS.md.tmp.$$"
    cp "${INSTRUCTION_SRC}" "${INSTRUCTION_TMP}" && mv "${INSTRUCTION_TMP}" "${DSH_HOME}/AGENTS.md" \
        || { echo "[dsh-entrypoint] ERROR: 写入全局指令失败" >&2; rm -f "${INSTRUCTION_TMP}"; exit 1; }
    echo "[dsh-entrypoint] 已写入全局指令: ${DSH_HOME}/AGENTS.md"
fi

# ---- LLM patch：来自 dsh-llm-credentials 注入的 DSH_LLM_* 环境变量 ----
# 与 Compose 入口同源；密钥只通过 apiKeyEnv 引用，不写入 patch 文件。
# Compose 已自行生成 DSH_RUNTIME_PATCH（含 workflow 段）时不重复生成。
LLM_PATCH_FILE=""
if [ -z "${DSH_RUNTIME_PATCH:-}" ] && { [ "${DSH_LLM_ENABLED:-false}" = "true" ] || [ -n "${DSH_LLM_PROVIDER_ID:-${DSH_LLM_MODEL:-${DSH_LLM_BASE_URL:-}}}" ]; }; then
    LLM_PATCH_FILE="${TMPDIR:-/tmp}/cordis.llm.patch.$$.yml"
    PROVIDER="${DSH_LLM_PROVIDER_ID:-aliyun-maas}"
    API="${DSH_LLM_API:-openai-completions}"
    BASE_URL="${DSH_LLM_BASE_URL:-https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1}"
    MODEL="${DSH_LLM_MODEL:-qwen3.8-flash}"
    API_KEY_ENV="${DSH_LLM_API_KEY_ENV:-DSH_API_KEY}"
    DISABLE_THINKING="${DSH_LLM_DISABLE_THINKING:-true}"

    # YAML 双引号字符串：转义反斜杠与双引号，避免端点/名称中的特殊字符破坏结构。
    yaml_quote() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }
    Q_PROVIDER="$(yaml_quote "$PROVIDER")"
    Q_API="$(yaml_quote "$API")"
    Q_BASE_URL="$(yaml_quote "$BASE_URL")"
    Q_MODEL="$(yaml_quote "$MODEL")"
    Q_API_KEY_ENV="$(yaml_quote "$API_KEY_ENV")"

    cat > "$LLM_PATCH_FILE" <<EOF
- id: llm-pi-ai
  config:
    providers:
      "${Q_PROVIDER}":
        apiKeyEnv: ${Q_API_KEY_ENV}
        api: "${Q_API}"
        baseURL: "${Q_BASE_URL}"
        compat:
          supportsDeveloperRole: false
EOF
    if [ "$DISABLE_THINKING" = "true" ]; then
        cat >> "$LLM_PATCH_FILE" <<EOF
          thinkingFormat: qwen
        reasoning: 'off'
        models:
          - id: "${Q_MODEL}"
            # pi-ai 要求 reasoningEfforts 至少提供一个 'off' 之外的档位
            reasoningEfforts:
              'off':
              'high': 'high'
EOF
    else
        cat >> "$LLM_PATCH_FILE" <<EOF
        models:
          - id: "${Q_MODEL}"
EOF
    fi
    cat >> "$LLM_PATCH_FILE" <<EOF
- id: agent-default-model
  config:
    provider: "${Q_PROVIDER}"
    model: "${Q_MODEL}"
EOF
fi

# ConfigMap/bind mount 只读，部署基线作为 launcher 的 --patch invocation layer
# 传给 DSH；不能直接写 profile cordis.patch.yml，否则 Web 设置页保存时会覆盖部署基线。
# 插件 patch 追加到 LLM patch 之后，两者合成一个 --patch 文件。
if [ -n "$LLM_PATCH_FILE" ]; then
    if [ -n "${DSH_PROFILE_PATCH_SOURCE:-}" ] && [ -f "$DSH_PROFILE_PATCH_SOURCE" ]; then
        cat "$DSH_PROFILE_PATCH_SOURCE" >> "$LLM_PATCH_FILE"
    fi
    DSH_RUNTIME_PATCH="$LLM_PATCH_FILE"
elif [ -n "${DSH_PROFILE_PATCH_SOURCE:-}" ]; then
    if [ ! -f "$DSH_PROFILE_PATCH_SOURCE" ]; then
        echo "[dsh-entrypoint] ERROR: profile patch not found: ${DSH_PROFILE_PATCH_SOURCE}" >&2
        exit 1
    fi
    DSH_RUNTIME_PATCH="${DSH_RUNTIME_PATCH:-${DSH_PROFILE_PATCH_SOURCE}}"
fi

mkdir -p "$TOKEN_DIR"

# ---- 跨区域远端 SSH 密钥准备 ----
# K8s Secret 在无 fsGroup 时属主为 root，uid=1000 无法读取 0600 文件；
# 因此以 0444 挂载至 /run/dsh-ssh-secret，启动时复制为 uid=1000 专有的 0600 文件。
if [ -d /run/dsh-ssh-secret ] && [ -f /run/dsh-ssh-secret/id_ed25519 ]; then
    mkdir -p /tmp/dsh-ssh
    chmod 700 /tmp/dsh-ssh
    cp /run/dsh-ssh-secret/id_ed25519 /tmp/dsh-ssh/id_ed25519
    [ -f /run/dsh-ssh-secret/known_hosts ] && cp /run/dsh-ssh-secret/known_hosts /tmp/dsh-ssh/known_hosts
    if [ -f /run/dsh-ssh-secret/config ]; then
        sed 's|/home/dsh/\.ssh/|/tmp/dsh-ssh/|g' /run/dsh-ssh-secret/config > /tmp/dsh-ssh/config
    fi
    chmod 600 /tmp/dsh-ssh/*
    echo "[dsh-entrypoint] 已准备远端 SSH 运行时凭据: /tmp/dsh-ssh"
fi
# token 卷会跨容器重建保留；必须先清掉上一进程的凭据，避免新进程尚未就绪时
# api-gateway 继续下发旧 token，浏览器随后收到 DSH 的 404（一次性 token 已失效）。
rm -f "$TOKEN_FILE" "${TOKEN_FILE}.tmp" "${TOKEN_DIR}/heap-snapshot-ready"
: > "$LOG_FILE"

# ---- 技能管理服务 ----
# 管理台写入链路：api-gateway(/api/dsh/skills, require_admin) -> Service:8080
#   -> dsh-proxy(/__internal/skills/) -> 127.0.0.1:${DSH_SKILL_ADMIN_PORT}
# 只监听回环地址，不新增公网暴露面；服务崩溃由本循环重启，不影响 DSH 主进程。
if [ "${DSH_SKILL_ADMIN_ENABLED:-true}" = "true" ]; then
    (
        while true; do
            node /opt/dsh-skill-admin/server.mjs || true
            echo "[dsh-entrypoint] WARN: 技能管理服务退出，2s 后重启" >&2
            sleep 2
        done
    ) &
    echo "[dsh-entrypoint] 已启动技能管理服务: 127.0.0.1:${DSH_SKILL_ADMIN_PORT:-3099}"
fi

# 只绑定 127.0.0.1：非 loopback 绑定会触发上游的暴露告警，
# 而 0.0.0.0 会被上游在加载期直接拒绝。
set -- dsh \
    --profile "$DSH_PROFILE"
if [ -n "${DSH_RUNTIME_PATCH:-}" ]; then
    set -- "$@" --patch "$DSH_RUNTIME_PATCH"
fi
set -- "$@" \
    --host 127.0.0.1 \
    --port "$DSH_PORT" \
    --public-url "$DSH_PUBLIC_URL" \
    --trusted-host "$DSH_TRUSTED_HOST" \
    --no-open
if { [ "$HEAP_SNAPSHOT_ENABLED" = "true" ] || [ "$HEAP_SNAPSHOT_ENABLED" = "1" ]; } && [ -f "$HEAP_DIAGNOSTICS_MODULE" ]; then
    export DSH_HEAP_SNAPSHOT_DIR="$HEAP_SNAPSHOT_DIR" DSH_HEAP_SNAPSHOT_MAX_FILES="$HEAP_SNAPSHOT_MAX_FILES" TOKEN_DIR
    node "$HEAP_DIAGNOSTICS_MODULE" || true
    # 仅给主 DSH 进程加载诊断器，不能让插件安装、技能服务也触发自动快照。
    shift
    set -- node --require "$HEAP_DIAGNOSTICS_MODULE" "$(command -v dsh)" "$@"
fi
"$@" > "$LOG_FILE" 2>&1 &
DSH_PID=$!
# 启动阶段埋点：记录从 DSH 主进程拉起到 token 落盘的耗时，便于定位慢启动发生在哪一层。
DSH_START_TS=$(date +%s)
dsh_elapsed() { echo $(( $(date +%s) - DSH_START_TS )); }
echo "[dsh-entrypoint] DSH 主进程已启动 pid=$DSH_PID t=0s"

capture_heap_snapshot() {
    [ "$HEAP_SNAPSHOT_ENABLED" = "true" ] || [ "$HEAP_SNAPSHOT_ENABLED" = "1" ] || return 0
    kill -0 "$DSH_PID" 2>/dev/null || return 0
    # 只有诊断器明确写入同一 PID 的就绪文件后，SIGUSR2 才是安全的采集信号。
    [ "$(cat "${TOKEN_DIR}/heap-snapshot-ready" 2>/dev/null || true)" = "$DSH_PID" ] || return 0
    rm -f "${TOKEN_DIR}/heap-snapshot-done.${DSH_PID}"
    if kill -USR2 "$DSH_PID" 2>/dev/null; then
        ELAPSED=0
        while [ "$ELAPSED" -lt "$HEAP_SNAPSHOT_TIMEOUT_SECONDS" ]; do
            [ ! -f "${TOKEN_DIR}/heap-snapshot-done.${DSH_PID}" ] || return 0
            kill -0 "$DSH_PID" 2>/dev/null || return 0
            sleep 1
            ELAPSED=$((ELAPSED + 1))
        done
        echo "[dsh-entrypoint] WARN: 堆快照采集等待超时，继续有界退出" >&2
    fi
}

handle_termination() {
    [ "$TERMINATION_HANDLED" -eq 0 ] || return 0
    TERMINATION_HANDLED=1
    capture_heap_snapshot
    kill -TERM "$DSH_PID" 2>/dev/null || true
    # 采集最多 20 秒，再给主进程 5 秒收尾，整体小于默认 30 秒优雅期。
    SHUTDOWN_WAIT=0
    while kill -0 "$DSH_PID" 2>/dev/null && [ "$SHUTDOWN_WAIT" -lt 5 ]; do
        sleep 1
        SHUTDOWN_WAIT=$((SHUTDOWN_WAIT + 1))
    done
    kill "${TAIL_PID:-}" 2>/dev/null || true
    exit 143
}

set +e
trap handle_termination TERM INT

# 把日志持续转发到容器 stdout，避免重定向到文件后 kubectl logs 看不到内容
tail -f "$LOG_FILE" &
TAIL_PID=$!

# 轮询等待上游就绪行。该行在 Loader 树就绪后才打印，是官方 readiness 信号。
# 启动超过 120 秒时继续等待；K8s startupProbe 负责限制总启动时间。
TOKEN=""
I=0
while kill -0 "$DSH_PID" 2>/dev/null; do
    LINE=$(grep -m1 '^dsh web: .*token=' "$LOG_FILE" 2>/dev/null || true)
    if [ -n "$LINE" ]; then
        # 形如 `dsh web: https://host/dsh/?token=xxx`，取 token= 之后的部分
        TOKEN="${LINE##*token=}"
        break
    fi
    I=$((I + 1))
    if [ "$I" -eq 120 ]; then
        echo "[dsh-entrypoint] WARN: $(dsh_elapsed)s 内未捕获 launch token，继续等待上游就绪" >&2
    fi
    sleep 1
done

if [ -n "$TOKEN" ]; then
    echo "[dsh-entrypoint] launch token 已捕获 t=$(dsh_elapsed)s，准备写入 $TOKEN_FILE"
    # 原子写入且显式允许 nginx sidecar 读取，避免继承严格 umask 后返回 403。
    printf '%s' "$TOKEN" > "${TOKEN_FILE}.tmp"
    chmod 0644 "${TOKEN_FILE}.tmp"
    mv -f "${TOKEN_FILE}.tmp" "$TOKEN_FILE"
else
    echo "[dsh-entrypoint] ERROR: DSH 退出前未捕获 launch token" >&2
fi

# 前台等待 dsh 退出：dsh 挂了容器就退出，交给 kubelet 重启并重新抓取 token
set +e
wait "$DSH_PID"
CODE=$?
kill "$TAIL_PID" 2>/dev/null || true
exit "$CODE"
