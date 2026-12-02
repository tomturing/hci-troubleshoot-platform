"""晋级脚本与镜像构建矩阵的服务 key 契约。

背景（真实故障）：新增服务时只把 deploy key 登记进镜像构建矩阵
``scripts/ci/resolve_image_build_plan.py``，却忘了同步登记到晋级脚本
``scripts/ops/sync-env-repo-tags.sh`` 的 ``service_repository()`` 映射，
会导致发布期晋级以"未知服务 key"中断，**整批服务的 image tag 都不再更新**
（线上静默停在旧版本，前端看起来"没问题"其实根本没发布）。

本契约把两处绑定：凡是镜像构建计划会输出的 deploy key，晋级脚本必须认得。
"""

from __future__ import annotations

import importlib.util
import os
import re
import subprocess
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
PLAN_SCRIPT = REPO_ROOT / "scripts" / "ci" / "resolve_image_build_plan.py"
SYNC_SCRIPT = REPO_ROOT / "scripts" / "ops" / "sync-env-repo-tags.sh"


def _load_plan_module():
    spec = importlib.util.spec_from_file_location("resolve_image_build_plan", PLAN_SCRIPT)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def deploy_keys() -> set[str]:
    """镜像构建矩阵会写入环境仓库的 deploy key 集合。"""
    module = _load_plan_module()
    return {key for _, _, key in module.ALL_SERVICES if key} | set(module.DSH_DEPLOY_TARGETS)


def sync_script_keys() -> set[str]:
    """晋级脚本 service_repository() 的 case 分支标签集合。"""
    content = SYNC_SCRIPT.read_text(encoding="utf-8")
    assert "service_repository()" in content, "晋级脚本结构变更，契约需同步调整"
    case_block = content.split("service_repository() {", 1)[1]
    return set(re.findall(r"^\s{4}([A-Za-z][A-Za-z0-9]*)\)\s", case_block, flags=re.M))


def test_env_repo_sync_script_knows_every_deploy_key() -> None:
    """镜像矩阵的 deploy key 必须都能被晋级脚本解析，否则发布会被中断。"""
    missing = deploy_keys() - sync_script_keys()
    assert not missing, (
        f"{SYNC_SCRIPT.name} 缺少服务 key 映射：{sorted(missing)}；新增服务必须同时更新镜像构建矩阵与晋级脚本"
    )


def test_contract_scripts_are_reachable() -> None:
    """防止脚本改名/挪位导致契约测试变成空集合而失效。"""
    keys = deploy_keys()
    assert len(keys) >= 10, f"deploy key 过少，可能是矩阵解析失败：{sorted(keys)}"
    assert len(sync_script_keys()) >= 10, "晋级脚本 case 分支过少，可能正则已失效"


def _prepare_dsh_environment(tmp_path: Path) -> Path:
    environment = tmp_path / "environments" / "dev"
    environment.mkdir(parents=True)
    (environment / "values.yaml").write_text("dbMigrate:\n  image:\n    tag: old\n", encoding="utf-8")
    for filename in ("dsh-values.yaml", "dsh-offline-values.yaml"):
        (environment / filename).write_text(
            "dsh:\n"
            "  image:\n"
            "    repository: dsh\n"
            "    tag: old\n"
            "  plugins:\n"
            "    packages:\n"
            "      - /opt/dsh-plugins/old.tgz\n"
            "    entries: []\n",
            encoding="utf-8",
        )
    return environment


def _run_sync(tmp_path: Path, services_csv: str) -> None:
    env = os.environ.copy()
    env.update(
        {
            "ENV_REPO_PATH": str(tmp_path),
            "TARGET_ENV": "dev",
            "IMAGE_TAG": "new-tag",
            "SERVICES_CSV": services_csv,
            "SKIP_DB_MIGRATE": "true",
        }
    )
    subprocess.run(["bash", str(SYNC_SCRIPT)], check=True, env=env, capture_output=True, text=True)


def test_dsh_sync_updates_only_ordinary_values(tmp_path: Path) -> None:
    """deploy key dsh 只推进 DSH-V1，不能连带滚动离线实例。"""
    environment = _prepare_dsh_environment(tmp_path)
    _run_sync(tmp_path, "dsh")

    ordinary = (environment / "dsh-values.yaml").read_text(encoding="utf-8")
    offline = (environment / "dsh-offline-values.yaml").read_text(encoding="utf-8")
    assert 'tag: "new-tag"' in ordinary
    assert "file:/opt/dsh-plugins/v1/deepseek-harness-wecom" in ordinary
    assert ".tgz" not in ordinary
    assert "tag: old" in offline
    assert "/opt/dsh-plugins/old.tgz" in offline


def test_dsh_offline_sync_updates_only_offline_values(tmp_path: Path) -> None:
    """deploy key dshOffline 只推进 DSH-V2，诊断实例必须保持原样。"""
    environment = _prepare_dsh_environment(tmp_path)
    _run_sync(tmp_path, "dshOffline")

    ordinary = (environment / "dsh-values.yaml").read_text(encoding="utf-8")
    offline = (environment / "dsh-offline-values.yaml").read_text(encoding="utf-8")
    assert "tag: old" in ordinary
    assert "/opt/dsh-plugins/old.tgz" in ordinary
    assert 'tag: "new-tag"' in offline
    assert "file:/opt/dsh-plugins/v2/hci-weknora-diagnosis" in offline
    assert ".tgz" not in offline


def test_dsh_sync_updates_both_when_both_keys_requested(tmp_path: Path) -> None:
    """公共层/共享插件会给两个 key，同步脚本必须同时更新两份 values。"""
    environment = _prepare_dsh_environment(tmp_path)
    _run_sync(tmp_path, "dsh,dshOffline")

    for filename in ("dsh-values.yaml", "dsh-offline-values.yaml"):
        content = (environment / filename).read_text(encoding="utf-8")
        assert 'tag: "new-tag"' in content, f"{filename} 未同步 DSH tag"
        assert ".tgz" not in content, f"{filename} 仍引用版本化插件包"
    assert "file:/opt/dsh-plugins/v1/deepseek-harness-wecom" in (environment / "dsh-values.yaml").read_text(
        encoding="utf-8"
    )
    assert "file:/opt/dsh-plugins/v2/hci-weknora-diagnosis" in (environment / "dsh-offline-values.yaml").read_text(
        encoding="utf-8"
    )


def test_ci_remote_verification_checks_both_dsh_values_files() -> None:
    """晋级 job 推送后的远端复核必须读回普通与 DSH-V2 两份 values 并传满三个参数。

    2026-12-01 实测事故：函数签名改成三参数后，远端复核仍按两参数调用，`$3` unbound
    让 dev 晋级成功、staging 从未执行；只改函数体而漏改调用点不会被任何现有测试发现。
    """
    workflow = (REPO_ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
    calls = [line.strip() for line in workflow.splitlines() if line.strip().startswith('verify_values_file "')]
    assert len(calls) >= 2, f"晋级 job 的校验调用数量异常，正则可能已失效：{calls}"
    for call in calls:
        assert call.count('"${') == 3, f"verify_values_file 必须传三个文件参数：{call}"
    assert 'git show "origin/main:${DSH_OFFLINE_VALUES_FILE}"' in workflow, "远端复核没有读回 DSH-V2 values"


def test_ci_verification_maps_dsh_offline_key_to_offline_values() -> None:
    """dshOffline 是 deploy key，不是 values 块名；CI 必须映射到 dsh 块与 Offline 文件。"""
    workflow = (REPO_ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
    assert 'elif [[ "${service}" == "dshOffline" ]]; then' in workflow
    assert 'service_file="${dsh_offline_file}"' in workflow
    assert 'key="dsh"' in workflow
    # 未被请求的实例若被同步脚本误改，必须在提交前被拦下。
    assert "未请求 dshOffline 标签更新" in workflow
