"""DSH WeKnora 诊断 bundle 运行时契约测试。"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DOCKERFILE = ROOT / "dsh" / "Dockerfile"
ENTRYPOINT = ROOT / "dsh" / "docker-entrypoint.sh"
MANIFEST = ROOT / "dsh" / "plugin-manifest.json"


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
