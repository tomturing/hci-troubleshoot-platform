#!/usr/bin/env python3
"""生成 log_collect 插件 P1 直传鉴权修复的 acli 插件 spec（builtin_override）。

背景：工单 Q2026121600687。5888 开启 ACLI_P1_REQUIRE_AUTH=1 后，节点 P1 直传
在 /init_upload 被 401，根因是 acli log_collect 的 remote_transfer.py 传输层
丢弃了 -u headers / -H 全局头 / basic_auth，请求不带 Authorization。

本脚本把修复后的两个脚本作为 extra_files 覆盖到出厂 log_collect 插件：
  - tools/lmt_collect_info/support_bundle_cluster/lib/remote_transfer.py
  - tools/lmt_collect_info/sfd_main.py

spec 由平台 domain 层 prepare_spec 编译，spec_hash 与服务端算法逐字节一致；
桥侧 acli_sync 对 builtin_override 先 cp -a 出厂完整树，再只覆盖这两个文件，
其余 92 个出厂资产原样保留。

用法（现场 id 必须显式传入，脚本不保存任何现场值）：
    python3 scripts/gen_log_collect_p1_auth_spec.py \
        --remote-transfer <修复后的 remote_transfer.py 路径> \
        --sfd-main <修复后的 sfd_main.py 路径> \
        --plugin-uuid <从目标节点 manifest.json 读取的原 id> \
        --out <输出 spec JSON 路径>

    # 自检（不写文件，校验 spec 合法并打印 spec_hash）
    python3 scripts/gen_log_collect_p1_auth_spec.py --check ...
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
DOMAIN_PATH = REPO_ROOT / "backend" / "case-service" / "app" / "domain" / "acli_plugin_spec.py"

# 现场注册项原 id 由命令行 --plugin-uuid 传入：不同环境出厂 id 不同，禁止硬编码现场值。
PLUGIN_NAME = "log_collect"
VERSION = "1.0.1"  # 修复版；register_item.version 变化亦触发节点覆盖
CHANGE_LOG = (
    "P1直传鉴权修复：remote_transfer.py 传输层透传 -u headers / -H 全局头 / basic_auth "
    "到 /init_upload 与 /upload_chunk；401/403 不误报成功、失败原因脱敏写入 upload_error；"
    "sfd_main.py 将上传失败原因写入 progress.json.upload_error 并保持压缩包。"
)

REMOTE_TRANSFER_REL = "tools/lmt_collect_info/support_bundle_cluster/lib/remote_transfer.py"
SFD_MAIN_REL = "tools/lmt_collect_info/sfd_main.py"


def load_domain():
    spec = importlib.util.spec_from_file_location("acli_plugin_spec_domain", DOMAIN_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def build_spec(remote_transfer_src: str, sfd_main_src: str, plugin_uuid: str) -> dict:
    raw = {
        "update_mode": "builtin_override",
        "plugin_name": PLUGIN_NAME,
        "plugin_uuid": plugin_uuid,
        "display_name": "日志收集",
        "title_zh": "日志收集",
        "title_en": "Log Collect",
        "description_zh": "HCI 日志收集（P1 直传鉴权修复版）",
        "description_en": "HCI log collection (P1 direct-upload auth fix)",
        "vendor_name": "HTP",
        "change_log": CHANGE_LOG,
        "version": VERSION,
        "acli_version": ">=1.0.0",
        "source": 1,
        "status": 1,
        "arch": 1,
        "interpreter": "bash",
        # builtin_override 不写 wrapper/bin，script_content 仅满足契约必填
        "script_filename": "troubleshoot.sh",
        "script_content": "#!/bin/bash\n# builtin_override：仅覆盖 extra_files 声明的脚本，入口保留出厂原件。\n",
        "parameters": [],
        "extra_files": [
            {"path": REMOTE_TRANSFER_REL, "mode": "0644", "content": remote_transfer_src},
            {"path": SFD_MAIN_REL, "mode": "0644", "content": sfd_main_src},
        ],
        "enable_completion": False,
        "passthrough_help": False,
        "enable_pid_lock": False,
        "timeout_seconds": 300,
        # 冒烟必须真实调用插件且不能是 --help。log_collect progress 为只读查询子命令，
        # 无参数即可执行（无任务时返回“任务不存在”亦属正常），满足实名冒烟要求。
        "smoke_args": "progress",
        "source_url": "",
    }
    domain = load_domain()
    # 复刻服务层 prepare_spec 的纯逻辑（避免引入 SQLAlchemy 依赖）：
    # normalize → validate → build_descriptor → validate_descriptor → compile
    spec = domain.normalize_spec(raw)
    validation = domain.validate_spec(spec)
    if not validation["ok"]:
        raise ValueError("spec 校验失败: {}".format(validation["errors"]))
    descriptor = domain.build_descriptor(spec)
    descriptor_check = domain.validate_descriptor(descriptor)
    if not descriptor_check["ok"]:
        raise ValueError("descriptor 校验失败: {}".format(descriptor_check["errors"]))
    return {
        "spec": spec,
        "validation": validation,
        "spec_hash": descriptor["spec_hash"],
        "plugin_name": spec["plugin_name"],
        "compiled": domain.compile_descriptor(descriptor),
        "descriptor": descriptor,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--remote-transfer", required=True)
    ap.add_argument("--sfd-main", required=True)
    ap.add_argument("--plugin-uuid", required=True,
                    help="现场 log_collect 出厂注册项原 id（从目标节点 manifest.json 读取，禁止硬编码）")
    ap.add_argument("--out", help="输出 spec JSON 路径；--check 时可省略")
    ap.add_argument("--check", action="store_true", help="仅校验并打印 spec_hash，不写文件")
    args = ap.parse_args()

    rt_src = Path(args.remote_transfer).read_text(encoding="utf-8")
    sfd_src = Path(args.sfd_main).read_text(encoding="utf-8")
    prepared = build_spec(rt_src, sfd_src, args.plugin_uuid)

    spec = prepared["spec"]
    print("plugin_name :", prepared["plugin_name"])
    print("version     :", spec["version"])
    print("spec_hash   :", prepared["spec_hash"])
    print("update_mode :", spec["update_mode"])
    print("files       :", sorted(f["path"] for f in prepared["compiled"]["files"]))
    print("validation  :", prepared["validation"])

    if args.check:
        return 0
    if not args.out:
        print("需要 --out 或 --check", file=sys.stderr)
        return 2
    payload = {
        "spec": spec,
        "spec_hash": prepared["spec_hash"],
        "plugin_name": prepared["plugin_name"],
        "descriptor": prepared["compiled"],
    }
    Path(args.out).write_text(
        json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    print("written     :", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
