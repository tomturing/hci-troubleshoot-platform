#!/usr/bin/env python3
"""根据 Git 变更生成 main 发布所需的最小镜像构建与部署计划。

该脚本只解决“哪些镜像必须重新构建”的问题，不决定 PR 质量门禁。它被
``ci.yml`` 的变更探测 job 调用，输出 GitHub Actions job output：

* ``matrix``：build-and-push 使用的动态 matrix；
* ``has_images``：本次是否需要构建业务镜像；
* ``deploy_services``：需要写入环境仓库 values 的服务 key；
* ``has_deploy_services``：是否需要更新业务服务 tag；
* ``db_migrate``：是否需要构建并发布 db-migrate 镜像。

安全优先级：共享依赖、前端共享依赖及无法归类的 Docker 构建输入均向上
扩散到全部相关镜像；仅文档、Helm values、测试和 CI 配置变更不会产生镜像。
手动触发没有可靠 diff，故意执行全量构建，作为发布复核逃生通道。
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from collections.abc import Iterable
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]

BACKEND_SERVICES = (
    ("api-gateway", "backend/api-gateway/Dockerfile", "apiGateway"),
    ("case-service", "backend/case-service/Dockerfile", "caseService"),
    ("conversation-service", "backend/conversation-service/Dockerfile", "conversationService"),
    ("agent-service", "backend/agent-service/Dockerfile", "agentService"),
    ("diagnosis-service", "backend/diagnosis-service/Dockerfile", "diagnosisService"),
    ("scheduler-service", "backend/scheduler-service/Dockerfile", "schedulerService"),
    ("kb-service", "backend/kb-service/Dockerfile", "kbService"),
    ("auth-service", "backend/auth-service/Dockerfile", "authService"),
)
FRONTEND_SERVICES = (
    ("customer-ui", "frontend/customer/Dockerfile", "customerUI"),
    ("admin-ui", "frontend/admin/Dockerfile", "adminUI"),
)
OTHER_SERVICES = (
    ("terminal-bridge", "terminal_bridge/Dockerfile", "terminalBridge"),
    # hci-sim 由独立 chart 消费，不同步到 hci-platform-env。
    ("hci-sim", "hci_sim/Dockerfile", None),
    # DSH 由独立 chart hci-platform-dsh 消费（部署在 hci-dsh 命名空间），但两个实例
    # 共用同一个镜像：构建只做一次，tag 写入哪几个 values 由 dsh_deploy_keys() 按变更路径决定。
    ("dsh", "dsh/Dockerfile", "dsh"),
)
ALL_SERVICES = BACKEND_SERVICES + FRONTEND_SERVICES + OTHER_SERVICES
SERVICE_NAMES = tuple(service for service, _, _ in ALL_SERVICES)
SHA_RE = re.compile(r"^[0-9a-f]{40}$")

DB_MIGRATE_PATHS = (
    "database/desired_schema.sql",
    "database/desired_extras.sql",
    "database/data-migrations/",
    # 种子数据由 Dockerfile.migrations COPY 进镜像，并在 PreSync 的 Step 5 执行。
    # 不列在这里的后果（2026-10-29 事故）：种子变更不重建镜像 → 不产生新 tag →
    # 不晋级 → ArgoCD 不 sync → PostSync db-seed 永远不会跑，种子静默不落地而 CI 全绿。
    "database/seeds/",
    "Dockerfile.migrations",
    "scripts/db-migrate.sh",
    "scripts/migration-runner.sh",
)

DSH_IMAGE_PATHS = (
    "dsh/Dockerfile",
    "dsh/heap-diagnostics.cjs",
    "dsh/docker-entrypoint.sh",
    "dsh/docker-compose-entrypoint.sh",
    "dsh/patch-inflight-fork.mjs",
    "dsh/patch-workspace-files.mjs",
    "dsh/plugin-manifest.json",
    "dsh/offline-tools/",
    "dsh/dsh_cockpit-rules/",
    "dsh/dsh_v1_plugins/",
    "dsh/dsh_v2_plugins/",
    "dsh/skills/",
    "dsh/agent-instructions/",
    "scripts/dsh/manage-plugins.mjs",
)

# 一个 dsh 镜像、两个部署目标。只有真正影响某实例的变更才推进该实例的 tag，
# 避免诊断侧的技能改动让离线实例跟着滚动重启。
DSH_DEPLOY_TARGETS = ("dsh", "dshOffline")
# 公共层：两个实例的镜像内容都来自这些文件，必须双推。
DSH_COMMON_PATHS = (
    "dsh/Dockerfile",
    "dsh/heap-diagnostics.cjs",
    "dsh/docker-entrypoint.sh",
    "dsh/docker-compose-entrypoint.sh",
    "dsh/patch-inflight-fork.mjs",
    "dsh/patch-workspace-files.mjs",
    "dsh/plugin-manifest.json",
    "dsh/offline-tools/",
    "scripts/dsh/manage-plugins.mjs",
)
# 只被诊断实例使用（技能与 v1 插件）。
DSH_ORDINARY_PATHS = (
    "dsh/dsh_v1_plugins/",
    "dsh/dsh_cockpit-rules/",
    "dsh/skills/",
    "dsh/agent-instructions/",
)
# 只被离线实例使用（v2 插件）；manifest 中同时登记在 v1/v2 的插件是公共插件，
# 必须双推——否则独立 tag 会让两实例的脱敏等能力分叉。
DSH_OFFLINE_PATHS = ("dsh/dsh_v2_plugins/",)


def dsh_shared_plugin_paths() -> tuple[str, ...]:
    """从 manifest 的 v1/v2 交集推导共享插件源码目录，避免硬编码插件名后漂移。"""
    manifest = json.loads((REPO_ROOT / "dsh" / "plugin-manifest.json").read_text(encoding="utf-8"))
    v1 = set(manifest.get("instances", {}).get("v1", []))
    v2 = set(manifest.get("instances", {}).get("v2", []))
    plugins = manifest.get("plugins", {})
    missing = (v1 | v2) - set(plugins)
    if missing:
        raise ValueError(f"DSH manifest 实例引用了未登记插件：{sorted(missing)}")
    return tuple(plugins[plugin_id]["source"].rstrip("/") for plugin_id in sorted(v1 & v2))


def dsh_deploy_keys(paths: Iterable[str], *, force_all: bool = False) -> set[str]:
    """按变更路径返回本次要推进 tag 的 DSH 部署目标（构建镜像仍只有 dsh 一个）。"""
    if force_all:
        return set(DSH_DEPLOY_TARGETS)
    keys: set[str] = set()
    shared_sources = dsh_shared_plugin_paths()
    for path in paths:
        if any(is_under(path, watched) for watched in DSH_COMMON_PATHS):
            keys.update(DSH_DEPLOY_TARGETS)
        if any(is_under(path, watched) for watched in DSH_ORDINARY_PATHS):
            keys.add("dsh")
        if any(is_under(path, watched) for watched in DSH_OFFLINE_PATHS):
            keys.add("dshOffline")
            if any(path == source or path.startswith(f"{source}/") for source in shared_sources):
                keys.add("dsh")
    return keys


def is_under(path: str, prefix: str) -> bool:
    return path == prefix.rstrip("/") or path.startswith(prefix)


def changed_files() -> list[str]:
    """返回当前事件的完整变更范围；手动触发返回空列表，由调用方转为全量。"""
    event_name = os.environ.get("GITHUB_EVENT_NAME", "")
    if event_name == "workflow_dispatch":
        return []

    if event_name == "pull_request":
        base = os.environ.get("GITHUB_BASE_SHA", "")
        head = os.environ.get("GITHUB_HEAD_SHA", "")
    else:
        # 当前 push 只处理相邻提交。历史漏发由下方服务级基线分别补偿；若这里
        # 再使用全局基线，promotion 清单会跨过已发布源码并重复触发镜像构建。
        base = os.environ.get("GITHUB_EVENT_BEFORE", "")
        head = os.environ.get("GITHUB_SHA", "")

    if not base or not head or base == "0" * 40:
        raise ValueError("事件缺少可比较的 base/head SHA；请使用 workflow_dispatch 执行全量发布复核")

    return changed_files_between(base, head)


def changed_files_between(base: str, head: str) -> list[str]:
    """返回两个已知提交之间的变更文件。

    故意传 ``--no-renames``：开启重命名识别时，``--name-only`` 对 R 项只输出
    目标路径，源路径（也就是「被移出」的那个目录）会消失。2026-10-29 的教训：
    把 ``database/data-migrations/056_x.sql`` 重命名为 ``database/seeds/06_x.sql``
    后，变更清单里只剩 seeds 路径，``database/data-migrations/`` 的删除完全不可见，
    db-migrate 镜像因此没重建、没晋级、集群也没同步。同一盲区对任何白名单
    （如从 ``backend/`` 移到 ``docs/``）都存在，故在公共取得处修正。
    """
    result = subprocess.run(
        ["git", "diff", "--no-renames", "--name-only", base, head],
        check=True,
        capture_output=True,
        text=True,
    )
    return [line.strip() for line in result.stdout.splitlines() if line.strip()]


def reconciliation_services(raw_baselines: str, current_sha: str, fallback_sha: str) -> set[str]:
    """识别被全局基线掩盖、但尚未形成持久发布意图的服务。

    每个服务分别与其最后一次发布基线比较。缺少服务基线时使用全局发布基线
    （或 event.before）作为保守比较起点；只有实际构建输入变化才允许补偿，
    避免首轮只发布单个服务后，所有未知服务在下一次无关 push 中被全量重建。
    """
    try:
        baselines = json.loads(raw_baselines or "{}")
    except json.JSONDecodeError as error:
        raise ValueError("服务发布基线不是合法 JSON") from error
    if not isinstance(baselines, dict) or not SHA_RE.fullmatch(current_sha) or not SHA_RE.fullmatch(fallback_sha):
        raise ValueError("服务发布基线或当前 SHA 非法")

    missing: set[str] = set()
    for service in SERVICE_NAMES:
        base = baselines.get(service)
        if not isinstance(base, str) or not SHA_RE.fullmatch(base):
            base = fallback_sha
        if base == current_sha:
            continue
        paths = changed_files_between(base, current_sha)
        affected, _ = select_services(paths, force_all=False)
        if service in affected:
            missing.add(service)
    return missing


def add_service(selected: set[str], service: str) -> None:
    selected.add(service)


def has_db_migrate_changes(paths: Iterable[str]) -> bool:
    """数据库迁移没有独立服务基线，继续从全局发布基线补偿漏发。"""
    return any(any(is_under(path, watched) for watched in DB_MIGRATE_PATHS) for path in paths)


def select_services(paths: Iterable[str], *, force_all: bool) -> tuple[set[str], bool]:
    """按 Dockerfile COPY 边界计算服务闭包，并返回 (services, db_migrate)。"""
    selected: set[str] = set()
    db_migrate = force_all

    if force_all:
        return {service for service, _, _ in ALL_SERVICES}, True

    for path in paths:
        if has_db_migrate_changes((path,)):
            db_migrate = True

        # Dockerfile 明确 COPY backend/shared 到每个后端镜像；根 pyproject/uv.lock
        # 只服务仓库级测试，不会进入这些镜像，不能把它们错误放大为全量发布。
        if path == ".dockerignore":
            selected.update(service for service, _, _ in ALL_SERVICES)
            continue
        if is_under(path, "backend/shared/"):
            selected.update(service for service, _, _ in BACKEND_SERVICES)
            continue

        # 共享镜像源脚本（deploy/docker/base/setup-mirror.sh）被全部后端
        # Dockerfile COPY，其变更与 backend/shared 同级：必须扩散到全部后端服务。
        if is_under(path, "deploy/docker/base/"):
            selected.update(service for service, _, _ in BACKEND_SERVICES)
            continue

        # pnpm 工作区/共享包会被两个 UI Dockerfile COPY。
        if is_under(path, "frontend/shared/") or path in {
            "frontend/package.json",
            "frontend/pnpm-lock.yaml",
            "frontend/pnpm-workspace.yaml",
            "frontend/.npmrc",
        }:
            selected.update(service for service, _, _ in FRONTEND_SERVICES)
            continue

        for service, dockerfile, _ in BACKEND_SERVICES:
            directory = dockerfile.removesuffix("Dockerfile")
            if is_under(path, directory) or path == dockerfile:
                add_service(selected, service)
                break
        else:
            for service, dockerfile, _ in FRONTEND_SERVICES:
                directory = dockerfile.removesuffix("Dockerfile")
                if is_under(path, directory) or path == dockerfile:
                    add_service(selected, service)
                    break
            else:
                if is_under(path, "terminal_bridge/"):
                    add_service(selected, "terminal-bridge")
                elif is_under(path, "hci_sim/"):
                    add_service(selected, "hci-sim")
                elif any(is_under(path, watched) for watched in DSH_IMAGE_PATHS):
                    add_service(selected, "dsh")
                elif is_under(path, "weknora/"):
                    # 只重建 UI；app/docreader/postgres/redis 是上游镜像副本。
                    add_service(selected, "weknora-ui")

    return selected, db_migrate


def emit(name: str, value: str) -> None:
    output_file = os.environ.get("GITHUB_OUTPUT")
    if output_file:
        with open(output_file, "a", encoding="utf-8") as handle:
            handle.write(f"{name}={value}\n")
    else:
        print(f"{name}={value}")


def main() -> int:
    event_name = os.environ.get("GITHUB_EVENT_NAME", "")
    force_all = event_name == "workflow_dispatch"
    try:
        paths = changed_files()
    except (OSError, subprocess.CalledProcessError, ValueError) as error:
        print(f"无法生成最小构建计划：{error}", file=sys.stderr)
        return 1

    selected, db_migrate = select_services(paths, force_all=force_all)
    recovered: set[str] = set()
    dsh_recovery_keys: set[str] = set()
    if event_name == "push":
        try:
            current_sha = os.environ.get("GITHUB_SHA", "")
            release_base = os.environ.get("GITHUB_RELEASE_BASE_SHA") or os.environ.get("GITHUB_EVENT_BEFORE", "")
            if not SHA_RE.fullmatch(current_sha) or not SHA_RE.fullmatch(release_base):
                raise ValueError("全局发布基线或当前 SHA 非法")
            # 服务镜像使用各自基线恢复；只有尚无独立基线的 db-migrate 需要
            # 继续检查全局发布区间，避免已完成的 hci-sim 源码被重复选中。
            recovery_paths = changed_files_between(release_base, current_sha)
            db_migrate = db_migrate or has_db_migrate_changes(recovery_paths)
            recovered = reconciliation_services(
                os.environ.get("GITHUB_SERVICE_RELEASE_BASELINES", ""),
                current_sha,
                release_base,
            )
            if "dsh" in recovered:
                # DSH 补偿也必须按路径定靶：服务级恢复只返回服务名，若在这里无条件双推，
                # 上一次只升 v1 的发布之后，下一次只改 v2 仍会被误升 v1，独立滚动就失效。
                dsh_recovery_keys = dsh_deploy_keys(recovery_paths)
        except (OSError, subprocess.CalledProcessError, ValueError) as error:
            print(f"无法生成服务级发布补偿计划：{error}", file=sys.stderr)
            return 1
        if recovered:
            print(f"  补偿服务: {', '.join(sorted(recovered))}")
            selected.update(recovered)
    by_name = {service: (dockerfile, deploy_key) for service, dockerfile, deploy_key in ALL_SERVICES}
    ordered = [service for service, _, _ in ALL_SERVICES if service in selected]
    matrix = [{"service": service, "context": ".", "dockerfile": by_name[service][0]} for service in ordered]
    # dsh 镜像只构建一次，但 tag 目标按变更路径拆分：技能改动只升诊断实例，
    # v2 插件改动只升离线实例，公共层/共享插件改动双升；补偿区间同样按路径判定。
    dsh_keys = dsh_deploy_keys(paths, force_all=force_all) | dsh_recovery_keys
    deploy_services: list[str] = []
    for service in ordered:
        key = by_name[service][1]
        if not key:
            continue
        if service == "dsh":
            deploy_services.extend(target for target in DSH_DEPLOY_TARGETS if target in dsh_keys)
        else:
            deploy_services.extend(part for part in key.split(",") if part)

    print("发布构建计划：")
    print(f"  event: {event_name}")
    print(f"  changed files: {len(paths)}")
    print(f"  images: {', '.join(ordered) or '无'}")
    print(f"  deploy services: {', '.join(deploy_services) or '无'}")
    print(f"  db-migrate: {'是' if db_migrate else '否'}")

    emit("matrix", json.dumps(matrix, separators=(",", ":")))
    emit("has_images", "true" if matrix else "false")
    emit("deploy_services", ",".join(deploy_services))
    emit("has_deploy_services", "true" if deploy_services else "false")
    emit("db_migrate", "true" if db_migrate else "false")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
