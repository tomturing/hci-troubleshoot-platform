"""DSH WeKnora 诊断 bundle 运行时契约测试。"""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DOCKERFILE = ROOT / "dsh" / "Dockerfile"
ENTRYPOINT = ROOT / "dsh" / "docker-entrypoint.sh"
MANIFEST = ROOT / "dsh" / "plugin-manifest.json"


def test_heap_diagnostics_admission_and_retention() -> None:
    """执行真实 Node 流，验证快照拒绝、原子发布和容量清理。"""
    subprocess.run(["node", "--test", str(ROOT / "dsh/tests/heap-diagnostics.test.cjs")], check=True, timeout=30)


def _manifest() -> dict:
    return json.loads(MANIFEST.read_text(encoding="utf-8"))


def test_plugin_manifest_declares_installable_bundles() -> None:
    """插件实例组合与运行目录以 manifest 为唯一事实源，源码必须是可直装的 npm bundle。"""
    manifest = _manifest()
    assert manifest["schemaVersion"] == 1
    assert set(manifest["instances"]) == {"v1", "v2"}

    runtime_paths: set[str] = set()
    for plugin_id, plugin in manifest["plugins"].items():
        source = ROOT / plugin["source"]
        package = json.loads((source / "package.json").read_text(encoding="utf-8"))
        assert package["name"] == plugin["packageName"], f"{plugin_id} 包名与 manifest 不一致"
        patch = package["dsh"]["bundle"]["patch"]
        assert (source / patch).is_file(), f"{plugin_id} 缺少 bundle patch 文件 {patch}"
        assert plugin["runtimePath"] not in runtime_paths, f"{plugin_id} 运行目录重复"
        runtime_paths.add(plugin["runtimePath"])

    for instance, plugin_ids in manifest["instances"].items():
        for plugin_id in plugin_ids:
            assert plugin_id in manifest["plugins"], f"{instance} 引用了未声明插件 {plugin_id}"

    offline_names = {manifest["plugins"][pid]["packageName"] for pid in manifest["instances"]["v2"]}
    ordinary_names = {manifest["plugins"][pid]["packageName"] for pid in manifest["instances"]["v1"]}
    assert "hci-weknora-diagnosis-bundle" in offline_names
    assert "hci-weknora-diagnosis-bundle" not in ordinary_names


def test_shipped_plugin_references_match_manifest_runtime_paths() -> None:
    """环境清单与 Compose 挂载必须覆盖 manifest 声明的全部固定运行目录。"""
    manifest = _manifest()
    runtime_paths = sorted(plugin["runtimePath"] for plugin in manifest["plugins"].values())
    env_text = (ROOT / ".env.example").read_text(encoding="utf-8")
    compose_text = (ROOT / "deploy" / "docker" / "docker-compose.yml").read_text(encoding="utf-8")

    assert ".tgz" not in env_text, ".env.example 仍引用版本化 tgz 制品"
    # Compose 允许整体挂载一个实例目录（例如 v2/），因此运行目录命中或落在某个挂载点之下都算覆盖。
    mount_targets = set(re.findall(r":/opt/dsh-plugins/([A-Za-z0-9._/-]+):ro", compose_text))
    assert mount_targets
    for runtime_path in runtime_paths:
        assert f"file:/opt/dsh-plugins/{runtime_path}" in env_text, f".env.example 缺少 {runtime_path}"
        covered = any(runtime_path == target or runtime_path.startswith(f"{target}/") for target in mount_targets)
        assert covered, f"Compose 未挂载 {runtime_path}，现有挂载点：{sorted(mount_targets)}"


def test_dsh_image_materializes_plugins_from_manifest() -> None:
    """镜像构建期按 manifest 物化固定目录，不再把 tgz 打进镜像或在启动时解包。"""
    dockerfile = DOCKERFILE.read_text()
    assert "FROM node:24.9.0-bookworm-slim AS plugin-builder" in dockerfile
    assert "dsh/plugin-manifest.json" in dockerfile
    assert "manage-plugins.mjs materialize --output /plugin-runtime" in dockerfile
    assert "COPY --from=plugin-builder /plugin-runtime /opt/dsh-plugins" in dockerfile
    assert ".tgz" not in dockerfile
    assert "dsh/plugins" not in dockerfile
    assert "uv sync" not in dockerfile


def test_dsh_runtime_seeds_current_rule_package_version() -> None:
    """镜像、入口与 Compose 必须共同引用同一新版本规则包，避免只升级源码不生效。"""
    rule_root = ROOT / "dsh" / "dsh_cockpit-rules" / "hci-diagnosis-1.6.0"
    manifest = json.loads((rule_root / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["packageId"] == "hci-diagnosis"
    assert manifest["version"] == "1.6.0"
    assert (rule_root / "knowledge" / "hci" / "skills" / "hci-disk-health-analyzer" / "SKILL.md").is_file()
    assert not list((rule_root / "knowledge").rglob("*.py"))

    dockerfile = DOCKERFILE.read_text(encoding="utf-8")
    assert "COPY dsh/dsh_cockpit-rules/hci-diagnosis-1.6.0 /opt/dsh-rules/v2/hci-diagnosis/1.6.0" in dockerfile
    entrypoint = ENTRYPOINT.read_text(encoding="utf-8")
    assert 'FUSION_RULE_SOURCE="/opt/dsh-rules/v2/hci-diagnosis/1.6.0"' in entrypoint
    assert 'hci-diagnosis/1.6.0' in entrypoint
    compose = (ROOT / "deploy" / "docker" / "docker-compose.yml").read_text(encoding="utf-8")
    assert "../../dsh/dsh_cockpit-rules/hci-diagnosis-1.6.0:/opt/dsh-rules/v2/hci-diagnosis/1.6.0:ro" in compose


def test_dsh_offline_parsers_are_vendored_and_trigger_image_build() -> None:
    """EVTX/ETL/ProcMon Worker 依赖必须随镜像离线安装，源码变更必须触发 DSH 构建。"""
    dockerfile = DOCKERFILE.read_text()
    assert "dsh/offline-tools/windows-log-tools/tools.lock.json" in dockerfile
    assert "COPY dsh/offline-tools/windows-log-tools/scripts/install_tools.py /app/windows-log-tools-build/scripts/install_tools.py" in dockerfile
    assert "RUN python3 /app/windows-log-tools-build/scripts/install_tools.py" in dockerfile
    assert "python3 -m venv /opt/windows-log-venv" in dockerfile
    assert "pip install --no-index --find-links=/app/windows-log-tools-build/vendor" in dockerfile
    assert "python-evtx==0.8.0 hexdump==3.3 etl-parser==1.0.1 construct==2.10.70" in dockerfile
    plan = (ROOT / "scripts" / "ci" / "resolve_image_build_plan.py").read_text()
    for constant in ("DSH_IMAGE_PATHS", "DSH_COMMON_PATHS"):
        block = plan[plan.index(f"{constant} = (") : plan.index(")", plan.index(f"{constant} = ("))]
        assert '"dsh/offline-tools/"' in block, constant
    ci = (ROOT / ".github" / "workflows" / "ci.yml").read_text()
    dsh_filter = ci[ci.index("            dsh_plugins:") : ci.index("            # 技能管理服务")]
    assert "'dsh/offline-tools/**'" in dsh_filter
    assert "python3 -m unittest discover -s dsh/offline-tools/windows-log-tools/tests" in ci


def _nginx_location(text: str, marker: str) -> str:
    """取 Nginx 单个 location 块，确保请求体上限放在正确的代理位置。"""
    lines = text.splitlines()
    for index, line in enumerate(lines):
        if line.strip().startswith("location ") and marker in line:
            block = [line]
            for follow in lines[index + 1:]:
                block.append(follow)
                if follow.strip() == "}":
                    return "\n".join(block)
            break
    raise AssertionError(f"未找到 Nginx location：{marker}")


def test_dsh_proxies_allow_rule_package_zip_uploads() -> None:
    """规则包上传经多层 Nginx；任一层保持默认 1MB 都会在到达 DSH 前返回 413。"""
    nginx_configs = [
        (ROOT / "dsh" / "docker-compose-nginx.conf", "location /dsh/ {"),
        (ROOT / "dsh" / "docker-compose-nginx-offline.conf", "location /dsh-offline/ {"),
        (ROOT / "deploy" / "helm" / "hci-platform-dsh" / "templates" / "configmap.yaml", "location {{ $ingressPath }}/ {"),
    ]
    for path, marker in nginx_configs:
        block = _nginx_location(path.read_text(encoding="utf-8"), marker)
        assert "client_max_body_size 64m;" in block, path
        assert "proxy_request_buffering off;" in block, path

    admin_nginx = (ROOT / "frontend" / "admin" / "nginx.conf").read_text(encoding="utf-8")
    for marker in ("location /dsh/ {", "location /dsh-offline/ {"):
        block = _nginx_location(admin_nginx, marker)
        assert "client_max_body_size 64m;" in block, marker
        assert "proxy_request_buffering off;" in block, marker
    for marker in ("location /api/deepseek-harness-session-bi/ {", "location /api/session-bi/ {"):
        block = _nginx_location(admin_nginx, marker)
        assert "client_max_body_size 64m;" in block, marker


def test_dsh_entrypoint_prunes_missing_file_dependencies() -> None:
    """持久化 profile 引用已移除的制品时，入口必须清理依赖而不是崩溃。"""
    entrypoint = ENTRYPOINT.read_text()
    assert "PROFILE_PACKAGE" in entrypoint
    assert 'spec.startsWith("file:")' in entrypoint
    assert "fs.existsSync(target)" in entrypoint
    assert "清理失效的 profile 依赖" in entrypoint
    assert "bundles.splice(index, 1)" in entrypoint


def test_dsh_entrypoint_skips_already_installed_bundles() -> None:
    """profile 已满足部署清单时不得重复解析 npm 依赖，避免启动探针超时。"""
    entrypoint = ENTRYPOINT.read_text()
    assert "PENDING_PACKAGES" in entrypoint
    assert "profile bundle 已全部满足" in entrypoint
    assert "npm_config_prefer_offline=true" in entrypoint


def test_dsh_entrypoint_forces_refresh_when_digest_changes() -> None:
    """file: 依赖摘要变化时先卸载旧包再安装，并在安装后复核摘要。"""
    entrypoint = ENTRYPOINT.read_text()
    assert 'pending.push([name, pkg, "force"])' in entrypoint
    assert 'dsh plugin --profile "$DSH_PROFILE" remove "$PLUGIN_NAME"' in entrypoint
    assert "digest 已变化，移除旧插件" in entrypoint
    assert "安装后摘要仍不匹配" in entrypoint


def test_dsh_chart_allows_slow_plugin_installation() -> None:
    """启动探针必须给受限网络下的插件安装留足时间。"""
    deployment = (ROOT / "deploy" / "helm" / "hci-platform-dsh" / "templates" / "deployment.yaml").read_text()
    assert "startupProbe:" in deployment
    assert "failureThreshold: 120" in deployment


def test_dsh_entrypoint_uses_generic_profile_bundle_installation() -> None:
    """入口脚本只按部署清单安装 bundle，不再推导旧 HCI Python 运行时。"""
    entrypoint = ENTRYPOINT.read_text()
    assert 'dsh plugin --profile "$DSH_PROFILE" add "$PACKAGE"' in entrypoint
    assert "hci-offline-diagnosis-bundle" not in entrypoint
    assert "HCI_DIAGNOSIS_PYTHON" not in entrypoint


# ---------------------------------------------------------------------------
# ai-troubleshoot 技能：镜像种子、入口播种与 Chart 开关
# ---------------------------------------------------------------------------

SKILL = ROOT / "dsh" / "skills" / "ai-troubleshoot"
CHART_VALUES = ROOT / "deploy" / "helm" / "hci-platform-dsh" / "values.yaml"
CHART_DEPLOYMENT = ROOT / "deploy" / "helm" / "hci-platform-dsh" / "templates" / "deployment.yaml"


def test_dsh_image_ships_skill_seed_with_its_only_runtime_dependency() -> None:
    """技能脚本只依赖 python3；转储 Worker 依赖只能从仓库 vendor 离线安装。"""
    dockerfile = DOCKERFILE.read_text()
    assert "apt-get install -y --no-install-recommends python3" in dockerfile
    # ai-troubleshoot 技能仍只使用标准库，Windump Worker 的第三方依赖必须
    # 使用镜像内固定 vendor，不能在构建期访问 PyPI。
    assert "pip install --no-index --find-links=/app/vendor" in dockerfile
    assert "pip install --index-url" not in dockerfile
    assert "python3 -m venv /opt/windump-venv" in dockerfile
    assert "COPY dsh/skills/ai-troubleshoot /opt/dsh-skills/ai-troubleshoot" in dockerfile
    assert "COPY dsh/agent-instructions /opt/dsh-agent-instructions" in dockerfile
    # 组装脚本与说明不进镜像
    assert "COPY dsh/skills /opt" not in dockerfile


def test_dsh_image_build_plan_covers_skill_paths() -> None:
    """改技能或全局指令必须触发 DSH 镜像重建，否则合并了也不会到达集群。"""
    plan = (ROOT / "scripts" / "ci" / "resolve_image_build_plan.py").read_text()
    block = plan[plan.index("DSH_IMAGE_PATHS = (") : plan.index(")", plan.index("DSH_IMAGE_PATHS = ("))]
    assert '"dsh/skills/"' in block
    assert '"dsh/agent-instructions/"' in block


def test_dsh_entrypoint_seeding_is_opt_in_and_never_overwrites_hot_edits() -> None:
    """两个实例共用镜像：不设置变量就不播种；技能已存在时保留现场版本（热编辑不被重启覆盖）。"""
    entrypoint = ENTRYPOINT.read_text()
    assert 'if [ -n "${DSH_SEED_SKILLS:-}" ]; then' in entrypoint
    assert 'if [ "${DSH_SEED_GLOBAL_INSTRUCTIONS:-false}" = "true" ]; then' in entrypoint
    assert "技能已存在，保留现场版本" in entrypoint
    # 技能名会拼进目录路径，必须拒绝路径分隔符与 . / ..
    assert "非法技能名" in entrypoint
    assert "镜像内不存在技能" in entrypoint
    # 临时目录必须在 skills 根之外，避免被 watcher 当成第二个技能
    assert 'SKILL_TMP="${DSH_HOME}/.seed-${SKILL_NAME}.$$"' in entrypoint
    assert 'cp -R "${SKILL_SRC}" "${SKILL_TMP}" && mv "${SKILL_TMP}" "${SKILL_DST}"' in entrypoint
    # 全局指令是部署基线：每次启动覆盖，而不是"不存在才写"
    assert 'mv "${INSTRUCTION_TMP}" "${DSH_HOME}/AGENTS.md"' in entrypoint


def test_dsh_chart_defaults_skills_off_and_wires_switches() -> None:
    """Chart 默认全部关闭，由需要技能的实例在环境仓显式开启。"""
    values = CHART_VALUES.read_text()
    skills_block = values[values.index("  skills:") :]
    assert "    seeds: []" in skills_block
    assert "    globalInstructions: false" in skills_block
    deployment = CHART_DEPLOYMENT.read_text()
    assert "DSH_SEED_SKILLS" in deployment
    assert "DSH_SEED_GLOBAL_INSTRUCTIONS" in deployment
    assert ".Values.dsh.skills.env" in deployment


def _skill_files() -> list[tuple[str, str]]:
    return [
        (str(p.relative_to(SKILL)), p.read_text(encoding="utf-8", errors="ignore"))
        for p in sorted(SKILL.rglob("*"))
        if p.is_file()
    ]


def test_ai_troubleshoot_skill_is_the_default_bound_task_path() -> None:
    """绑定工单的诊断任务默认走该技能，因此模型侧必须可见，且首轮先出初始排查计划。

    历史：PR1 曾用 `disable-model-invocation: true` 把技能整体排除出模型侧目录，
    结果企微群的每条消息都走旧三阶段协议、技能永远不被加载（Q2026120401527 实测
    系统提示里 skill 出现 0 次）。现改为默认路径，靠描述与全局指令收窄适用范围，
    并强制阶段 0 先出计划以满足通道"先计划后取证"的要求。
    """
    text = (SKILL / "SKILL.md").read_text(encoding="utf-8")
    frontmatter = text.split("---")[1]
    assert "name: ai-troubleshoot" in frontmatter
    # 可见性：没有 disable-model-invocation 才会进入 dsh-tool-skill 的目录
    assert "disable-model-invocation" not in frontmatter
    assert "user-invocable: true" in frontmatter
    # DSH 不认 allowed_tools，不能拿它当权限边界
    assert "allowed_tools" not in frontmatter
    # 阶段 0 必须逐字给出通道校验的三个标题，否则首轮计划缺失会被企微侧判违规
    assert "## 阶段 0：首轮先出「初始排查计划」（硬要求）" in text
    for heading in ("## 初始排查计划", "### 诊断起点", "### 云小服 初步推测"):
        assert heading in text, heading
    # 计划必须先于任何工具调用，且不允许为写计划先跑工具
    assert "在任何日志/文件/编排工具调用之前" in text
    assert "不要为了写计划先去跑工具" in text
    # 组装脚本整体重写 SKILL.md：模板与产物不一致会让下次组装静默回退线上行为
    template = (ROOT / "dsh" / "skills" / "build" / "templates" / "SKILL.md").read_text(encoding="utf-8")
    assert template == text


def test_dsh_global_instructions_route_bound_tasks_to_the_skill() -> None:
    """技能成为默认路径后，DSH 私有全局指令必须放行其脚本，同时守住只读边界。"""
    instructions = (ROOT / "dsh" / "agent-instructions" / "AGENTS.md").read_text(encoding="utf-8")
    assert "绑定工单目录的排障任务是本实例的默认诊断路径" in instructions
    # 规则包脚本禁令仍然有效，例外只针对该技能
    assert "不执行规则包脚本" in instructions
    assert "不放宽任何只读边界" in instructions
    # 非排障任务仍不得自动启用，避免企微群里的普通问答被误触发
    assert "不要启用该技能" in instructions


def test_ai_troubleshoot_skill_pins_report_template_and_bounds_investigation() -> None:
    """报告必须落到技能模板的章节，且编排后取证有上限。

    历史：Q2026120401612 首次跑通新路径时，模型跑完编排又自行取证 60+ 步、
    用自制结构写报告，群里 7 分钟只有一条计划，看起来和旧协议没区别。
    """
    text = (SKILL / "SKILL.md").read_text(encoding="utf-8")
    template = (SKILL / "templates" / "report.md").read_text(encoding="utf-8")
    # 模板里的八个一级章节，技能正文必须逐节点名，否则模型会自创结构
    for heading in ("一、基本信息", "二、问题描述", "三、日志分析", "四、根因分析",
                    "五、解决方案", "六、操作步骤", "七、相关配置", "八、类似案例"):
        assert heading in template, heading
        assert heading in text, heading
    # 报告落点与发送方式
    assert "AT_REPORTS_DIR/<icare-id>/README.md" in text
    assert "wecom_send_file" in text
    # 取证上限：有限次定点补查后必须出报告
    assert "累计不超过 15 次工具调用" in text
    assert "不要重复" in text


def test_ai_troubleshoot_skill_has_no_remote_fetch_or_code_repo_components() -> None:
    """本部署不做远程抓取、不接代码仓库：对应脚本与文档必须不存在，也不能被别处引用。"""
    files = dict(_skill_files())
    for rel in (
        "scripts/bin/log_fetcher.sh",
        "scripts/bin/clone_repos.sh",
        "scripts/bin/switch_branch.sh",
        "scripts/lib/vt_repos.sh",
        "references/repos.md",
        "references/stages/code-analyze.md",
    ):
        assert rel not in files, rel
    for rel, text in files.items():
        if rel == "references/configuration.md":
            continue  # 迁移对照表会点名这些脚本
        assert "clone_repos.sh" not in text, rel
        assert "log_fetcher.sh -m" not in text, rel


def test_ai_troubleshoot_skill_carries_no_credentials_or_stale_log_root() -> None:
    """原始案例里有一处带明文口令的 scp 命令；日志根已不是 /sf/log/<工单>，两者都必须为零。"""
    import re

    for rel, text in _skill_files():
        assert not re.search(r'-P "[^"]+"|sshpass -p', text), rel
        if rel.endswith(".md"):
            assert not re.search(r"/sf/log/(\{icare|\{id\}|Q\d{13})", text), rel
            # `**` 在 bash 里没有 globstar 时只匹配一层，对新旧工单布局都匹配不上
            assert "**/sf/log" not in text, rel


def test_ai_troubleshoot_scripts_keep_the_verified_fixes() -> None:
    """端到端验证时抓到的缺陷：空 reader、多节点截断、恒成立的降级判定、工单目录赋值。"""
    files = dict(_skill_files())
    stage2 = files["scripts/bin/stage2_parallel_search.sh"]
    assert 'local reader="cat"' in stage2
    assert "| head -10)" not in stage2
    assert "sort | head -200)" in stage2
    orchestrator = files["scripts/bin/parallel_orchestrator.sh"]
    assert 'BRANCH_SWITCHED" != "true" ] &&' not in orchestrator
    assert '"repos_ready":false' in orchestrator
    stage1 = files["scripts/bin/stage1_parallel_fetch.sh"]
    # config.sh 会先把 LOG_DIR 设成缓存目录，这里必须无条件赋值
    assert 'LOG_DIR="${AT_TICKET_ROOT:-/data/tickets}/${ICARE_ID}"' in stage1
    env_collector = files["scripts/bin/env_collector.sh"]
    assert "config_info/upgrade_info/version_info.json" in env_collector
    # 自进化只写数据目录，不改技能包内的参考指令；并发时用 flock 互斥
    assert 'HCI_REF="${DATA_DIR}/hci-logs-reference-changelog.md"' in files["scripts/bin/index_evolution.sh"]
    assert "flock -w 5 9" in files["scripts/bin/run_evolution.sh"]


def test_ai_troubleshoot_is_generated_by_the_build_script() -> None:
    """技能目录是机械改写的产物：必须有组装脚本与模板，且 README 明确禁止手改产物。"""
    build = ROOT / "dsh" / "skills" / "build"
    assert (build / "build_ai_troubleshoot.py").is_file()
    assert (build / "templates" / "SKILL.md").read_text(encoding="utf-8") == (SKILL / "SKILL.md").read_text(
        encoding="utf-8"
    )
    assert (build / "templates" / "configuration.md").read_text(encoding="utf-8") == (
        SKILL / "references" / "configuration.md"
    ).read_text(encoding="utf-8")
    assert "不要直接改" in (ROOT / "dsh" / "skills" / "README.md").read_text(encoding="utf-8")


def test_ai_troubleshoot_skill_carries_no_customer_site_identifiers() -> None:
    """客户现场标识必须在组装阶段统一脱敏；错误码/版本号是匹配知识，必须保留。"""
    import re

    patterns = (
        re.compile(r"\b(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\.\d{1,3}\b"),
        # 路径片段里的 Q 单号/十六进制紧邻下划线，不能用 \b 否则会漏掉 report_path 与锁文件名。
        re.compile(r"(?<![A-Za-z0-9])Q\d{13}(?!\d)"),
        re.compile(r"\b(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}\b"),
        re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),
        re.compile(r"(?<![A-Za-z0-9])[0-9a-fA-F]{16,}"),
    )
    for rel, text in _skill_files():
        for pat in patterns:
            assert not pat.search(text), (
                rel,
                pat.pattern,
                text[max(0, pat.search(text).start() - 30) : pat.search(text).end() + 30],
            )
    for path in SKILL.rglob("*"):
        if path.is_file():
            assert not re.search(r"Q\d{13}", path.name), path.name

    # 脱敏规则必须落在组装脚本里，且在 build() 中调用，组装后自检残留
    build = (ROOT / "dsh" / "skills" / "build" / "build_ai_troubleshoot.py").read_text(encoding="utf-8")
    assert "def redact_sensitive_data()" in build
    assert "redact_sensitive_data()" in build[build.index("def build()") :]
    assert "客户标识残留" in build
    # 模板源文件同样不能带真实标识（否则还会随 PR 发布）
    template = (ROOT / "dsh" / "skills" / "build" / "templates" / "SKILL.md").read_text(encoding="utf-8")
    for pat in patterns:
        assert not pat.search(template), pat.pattern

    # 路径字段也必须脱敏：工单号/十六进制曾藏在 report_path 的下划线后缀里逃过 \b 规则。
    files = dict(_skill_files())
    assert "root_cause_evo_<ticket-id>" in files["assets/data/root_cause_store.jsonl"]
    assert "volume_lock_volume_<hex-id>" in files["assets/data/root_cause_store.jsonl"]

    # 匹配知识保留
    assert "0x010015BF" in files["assets/data/cases/KB-040-启动超时无法连接到控制通道.md"]
    assert sum(1 for v in files.values() if "0x01" in v) > 5
    import json

    index = json.loads(files["assets/data/log_index.json"])
    assert "sfvt_vtpdaemon.log" in json.dumps(index, ensure_ascii=False)
