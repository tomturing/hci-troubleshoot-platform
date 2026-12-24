#!/usr/bin/env python3
"""生成 log_collect 插件加固 spec（builtin_override）。

背景：
  - 工单 Q2026121600687：5888 开启 ACLI_P1_REQUIRE_AUTH=1 后，节点 P1 直传
    在 /init_upload 被 401，根因是 remote_transfer.py 丢弃了 -u headers /
    -H 全局头 / basic_auth；同时需要把失败原因脱敏写入 upload_error。
  - 工单 Q2026122101095：平台两天采集 zip code:14 打包失败，acli 侧 error 字段
    恒空、打包失败仍写 completed/100%、空转交付日志；同步加固 plugin 入口的
    headers 隔离与配置合并逻辑。
  - v1.0.3（Q2026122200000 现场实证）：5888 /init_upload 强制要求 sha256 字段，
    缺失返回 400 sha256_required，导致 P1 直传失败并降级 P2；remote_transfer.py
    流式计算本地压缩包 sha256 随初始化请求提交。

本脚本把三个修复文件作为 extra_files 覆盖到出厂 log_collect 插件：
  - plugin（入口脚本，显式声明覆盖；桥侧需支持 builtin_override 覆盖 plugin）
  - tools/lmt_collect_info/support_bundle_cluster/lib/remote_transfer.py
  - tools/lmt_collect_info/sfd_main.py

spec 由平台 domain 层 prepare_spec 编译，spec_hash 与服务端算法逐字节一致；
桥侧 acli_sync 对 builtin_override 先 cp -a 出厂完整树，再只覆盖本清单声明的
文件，其余出厂资产原样保留。

用法（现场 id 必须显式传入，脚本不保存任何现场值）：
    python3 scripts/gen_log_collect_p1_auth_spec.py \
        --plugin-entry <修复后的 plugin 路径> \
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
VERSION = "1.0.3"  # 加固版；register_item.version 变化亦触发节点覆盖
CHANGE_LOG = (
    "P1直传鉴权修复 + 打包稳定性与入口加固 + 5888 sha256 契约：remote_transfer.py 传输层透传 -u headers / "
    "-H 全局头 / basic_auth 到 /init_upload 与 /upload_chunk，401/403 不误报成功、失败原因脱敏写入 upload_error，"
    "upload_init 流式计算压缩包 sha256 随初始化请求提交（修复 400 sha256_required）；"
    "sfd_main.py 写入 upload_error 并保留压缩包，zip 压缩独立捕获 stderr/stdout 尾部写入 error、"
    "压缩前记录源目录体量、打包失败写 failed+error 不再写 completed/100% 并保留源目录、修正空转上传日志；"
    "plugin 入口按 URL 隔离 headers、配置与命令行 headers 按字段合并、日志凭据脱敏。"
)

PLUGIN_ENTRY_REL = "plugin"
REMOTE_TRANSFER_REL = "tools/lmt_collect_info/support_bundle_cluster/lib/remote_transfer.py"
SFD_MAIN_REL = "tools/lmt_collect_info/sfd_main.py"


def load_domain():
    spec = importlib.util.spec_from_file_location("acli_plugin_spec_domain", DOMAIN_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def build_spec(plugin_entry_src: str, remote_transfer_src: str, sfd_main_src: str, plugin_uuid: str) -> dict:
    raw = {
        "update_mode": "builtin_override",
        "plugin_name": PLUGIN_NAME,
        "plugin_uuid": plugin_uuid,
        "display_name": "日志收集",
        "title_zh": "日志收集",
        "title_en": "Log Collect",
        "description_zh": "HCI 日志收集（P1 直传鉴权与打包稳定性加固版）",
        "description_en": "HCI log collection (P1 direct-upload auth and zip stability hardening)",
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
        "script_content": "#!/bin/bash\n# builtin_override：仅覆盖 extra_files 声明的文件，未声明时入口保留出厂原件。\n",
        "parameters": [],
        "extra_files": [
            {"path": PLUGIN_ENTRY_REL, "mode": "0755", "content": plugin_entry_src},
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
    ap.add_argument("--plugin-entry", required=True, help="修复后的 log_collect 插件入口 plugin 文件路径")
    ap.add_argument("--remote-transfer", required=True)
    ap.add_argument("--sfd-main", required=True)
    ap.add_argument("--plugin-uuid", required=True,
                    help="现场 log_collect 出厂注册项原 id（从目标节点 manifest.json 读取，禁止硬编码）")
    ap.add_argument("--out", help="输出 spec JSON 路径；--check 时可省略")
    ap.add_argument("--check", action="store_true", help="仅校验并打印 spec_hash，不写文件")
    args = ap.parse_args()

    plugin_src = Path(args.plugin_entry).read_text(encoding="utf-8")
    rt_src = Path(args.remote_transfer).read_text(encoding="utf-8")
    sfd_src = Path(args.sfd_main).read_text(encoding="utf-8")
    prepared = build_spec(plugin_src, rt_src, sfd_src, args.plugin_uuid)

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
