#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""normalize_logs.py - vdi-log-normalizer 的日志预处理一键脚本

把原先散落在 SKILL.md 里的 8 段 bash 模板（建目录 / 下载 / 选包 / 解压 / 校验）
收敛为一次调用，避免大模型逐段拼命令、多次往返。

流程（全部在一次调用内完成）：
  1. 建目录：<workdir>/<LOG_DIR>/{客户端日志,虚拟机OS日志,VDC日志,SBC服务器日志,
     PC纳管服务器,aspace日志,IOM日志,平台日志,Other}
  2. 获取：log_path 为 URL → wget 下载到类型目录；为本地路径 → 压缩包就地引用（不拷贝）、
     目录则 cp -rf 到类型目录
  3. 选包：同类型有多个压缩包且给了 --fault-time 时，挑「前后各一」需解压
  4. 解压：每个包解压到 <类型目录>/<去扩展名的包名>/ ；VDC 额外做第二级（内层
     svpnlog_*.tgz 各自解压到外层包同名目录下的同名子目录）
  5. 校验：确认同名子目录内有解压产物

用法（可重复传 --log 指定多个日志条目）：
  # 单类型、单包
  normalize_logs.py --log-type 终端日志 --log-path /data/cw_xxx.zip

  # 多包（逗号分隔）+ 故障时间选包
  normalize_logs.py --log-type vdc日志 \\
      --log-path 'http://.../log_a.tgz,http://.../log_e.tgz' \\
      --fault-time '2026-03-28 10:20~16:40'

  # 多类型（重复 --log-type/--log-path 配对）
  normalize_logs.py \\
      --log-type 终端日志 --log-path 'http://.../c.tar.gz' \\
      --log-type vdc日志  --log-path 'http://.../v.tgz'

  normalize_logs.py _selftest

退出码：0 成功（含 degraded）；1 失败。
输出：stdout JSON  {"status","command","workdir","log_dir","types":[...],"message"...}
"""

import argparse
import json
import os
import shutil
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try:
    from select_archive import parse_fault_time, select as select_archives
except ImportError:  # pragma: no cover
    parse_fault_time = None
    select_archives = None

LOG_DIR_NAME = "case-logs"
# 九大类目录（与 tools/extract_case.py 的 CATEGORIES 保持一致）
SUBDIRS = ["客户端日志", "虚拟机OS日志", "VDC日志", "SBC服务器日志",
           "PC纳管服务器", "aspace日志", "IOM日志", "平台日志", "Other"]
TYPE_TO_SUBDIR = {
    "终端日志": "客户端日志",
    "客户端日志": "客户端日志",
    "agent日志": "虚拟机OS日志",
    "虚拟机日志": "虚拟机OS日志",
    "qemu日志": "平台日志",
    "平台日志": "平台日志",
    "vdc日志": "VDC日志",
    "VDC日志": "VDC日志",
    "SBC日志": "SBC服务器日志",
    "aspace日志": "aspace日志",
    "IOM日志": "IOM日志",
}
ARCHIVE_EXTS = ("*.zip", "*.tar.gz", "*.tgz", "*.tar.bz2", "*.rar")


def _emit(status, data=None, message="", degraded_reason=None):
    payload = {"status": status, "command": "normalize_logs", "message": message,
               "degraded_reason": degraded_reason}
    payload.update(data or {})
    sys.stdout.write(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    sys.exit(0 if status in ("ok", "degraded") else 1)


def _strip_ext(name):
    for ext in (".tar.gz", ".tar.bz2", ".tgz", ".zip", ".rar"):
        if name.endswith(ext):
            return name[: -len(ext)]
    return os.path.splitext(name)[0]


def extract_one(arc, parent, extra=None, force=None):
    """解压 arc 到 parent/<去扩展名包名>/。返回 (ok, out_dir, err)。"""
    extra = extra or ""
    base = os.path.basename(arc)
    out = os.path.join(parent, _strip_ext(base))
    try:
        os.makedirs(out, exist_ok=True)
    except OSError as exc:
        return False, out, "无法创建解压目录 {}: {}".format(out, exc)

    kind = force
    if not kind:
        low = base.lower()
        if low.endswith(".zip"):
            kind = "zip"
        elif low.endswith(".tar.gz") or low.endswith(".tar.bz2") or low.endswith(".tgz"):
            kind = "tar"
        elif low.endswith(".rar"):
            kind = "rar"
        else:
            return False, out, "不支持的压缩格式：{}".format(base)

    if kind == "zip":
        cmd = ["unzip", "-o"] + ([extra] if extra else []) + [arc, "-d", out]
    elif kind == "tar":
        cmd = ["tar", "-xf", arc, "-C", out]
    elif kind == "rar":
        cmd = ["unrar", "x", "-o+", arc, out + "/"]
    else:
        return False, out, "未知解压器：{}".format(kind)

    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=1800)
    except (subprocess.TimeoutExpired, OSError) as exc:
        return False, out, "解压执行异常 {}: {}".format(base, exc)
    if proc.returncode != 0:
        return False, out, "解压失败 {}（{}）: {}".format(base, kind, proc.stderr.strip()[:300])
    return True, out, None


def download_one(url, dest_dir):
    """wget 下载到 dest_dir。返回 (ok, path, err)。"""
    base = url.split("?")[0].rstrip("/").split("/")[-1] or "download.bin"
    dest = os.path.join(dest_dir, base)
    try:
        proc = subprocess.run(["wget", "-c", "-O", dest, url],
                              capture_output=True, text=True, timeout=3600)
    except (subprocess.TimeoutExpired, OSError) as exc:
        return False, dest, "下载异常 {}: {}".format(url, exc)
    if proc.returncode != 0:
        return False, dest, "下载失败 {}: {}".format(url, proc.stderr.strip()[:300])
    return True, dest, None


def list_archives(d):
    """列出目录下的压缩包（不递归）。"""
    out = []
    if not os.path.isdir(d):
        return out
    for name in sorted(os.listdir(d)):
        full = os.path.join(d, name)
        if os.path.isfile(full) and name.lower().endswith(
                (".zip", ".tar.gz", ".tgz", ".tar.bz2", ".rar")):
            out.append(full)
    return out


def count_artifacts(d):
    """统计目录下（非压缩包的）文件数。"""
    n = 0
    for root, _dirs, files in os.walk(d):
        for f in files:
            if not f.lower().endswith((".zip", ".tar.gz", ".tgz", ".tar.bz2", ".rar")):
                n += 1
    return n


def process_type(log_type, paths, workdir, fault_time, do_clean):
    """处理单个日志类型的全部路径。返回 (ok, type_result, err)。"""
    subdir = TYPE_TO_SUBDIR.get(log_type)
    if not subdir:
        return False, None, "未知 log_type：{}（可选：{}）".format(
            log_type, "/".join(TYPE_TO_SUBDIR))
    td = os.path.join(workdir, subdir)
    if do_clean and os.path.isdir(td):
        shutil.rmtree(td, ignore_errors=True)
    try:
        os.makedirs(td, exist_ok=True)
    except OSError as exc:
        return False, None, "无法创建类型目录 {}: {}".format(td, exc)

    result = {"log_type": log_type, "subdir": subdir, "dir": td,
              "downloaded": [], "local_dirs": [], "selected": [],
              "extracted": [], "skipped": [], "artifact_count": 0, "notes": []}

    # --- 获取阶段 ---
    for raw in paths:
        raw = raw.strip()
        if not raw:
            continue
        if raw.startswith("http://") or raw.startswith("https://"):
            ok, dest, err = download_one(raw, td)
            if not ok:
                return False, result, err
            result["downloaded"].append(dest)
        elif os.path.isdir(raw):
            # 已解压目录：拷入类型目录（保留原名）
            target = os.path.join(td, os.path.basename(raw.rstrip("/")))
            try:
                if os.path.isdir(target):
                    shutil.rmtree(target, ignore_errors=True)
                shutil.copytree(raw, target)
            except (OSError, shutil.Error) as exc:
                return False, result, "目录拷贝失败 {}: {}".format(raw, exc)
            result["local_dirs"].append(target)
        elif os.path.isfile(raw):
            # 本地压缩包：拷入类型目录后解压 —— 保证产物目录自包含（可复检/可重跑），
            # 且与 URL 下载路径的落点一致（都在类型目录下）。不直接解压源位置，
            # 否则类型目录里只有解压产物而没有原始包，复检/重跑都做不到。
            target = os.path.join(td, os.path.basename(raw))
            if os.path.abspath(target) != os.path.abspath(raw):
                try:
                    shutil.copy2(raw, target)
                except (OSError, shutil.Error) as exc:
                    return False, result, "压缩包拷贝失败 {}: {}".format(raw, exc)
            result["notes"].append("本地压缩包已拷入类型目录：{}".format(target))
        else:
            return False, result, "路径不存在：{}".format(raw)

    # --- 选包阶段 ---
    # 获取阶段已把 URL 下载件与本地压缩包统一落到 td，故候选只需扫 td，
    # 不会重复计数、也不会漏掉本地包。
    archives = list_archives(td)

    to_extract = archives
    if fault_time and len(archives) > 1 and parse_fault_time and select_archives:
        ok, fault_dt, err = parse_fault_time(fault_time)
        if ok:
            sel, _entries, _after, _before, unparsed = select_archives(archives, fault_dt)
            selpaths = {s["path"] for s in sel}
            to_extract = [a for a in archives if a in selpaths]
            result["selected"] = [os.path.basename(a) for a in to_extract]
            result["skipped"] = [os.path.basename(a) for a in archives if a not in selpaths]
            if unparsed:
                # 无法解析日期的包一并解压兜底
                for u in unparsed:
                    if u not in to_extract:
                        to_extract.append(u)
                result["notes"].append(
                    "{} 个包文件名无法解析日期，已兜底解压：{}".format(
                        len(unparsed), ", ".join(os.path.basename(u) for u in unparsed)))
        else:
            result["notes"].append("故障时间解析失败（{}），降级为解压全部包".format(err))

    # 有故障时间但包在类型目录外（本地包），也按选包结果处理
    # --- 解压阶段 ---
    for arc in to_extract:
        # VDC 外层包是伪装成 .tgz 的加密 Zip，必须强制走 unzip + 密码
        if subdir == "VDC日志":
            force, extra = "zip", "-Pgreatsinfor"
        else:
            force, extra = None, None
        ok, out, err = extract_one(arc, td, extra, force)
        if not ok:
            return False, result, err
        result["extracted"].append({"archive": os.path.basename(arc), "out": out})

    # --- VDC 第二级 ---
    if subdir == "VDC日志":
        for entry in list(result["extracted"]):
            outdir = entry["out"]
            if not os.path.isdir(outdir):
                continue
            for name in sorted(os.listdir(outdir)):
                inner = os.path.join(outdir, name)
                if not os.path.isfile(inner):
                    continue
                low = name.lower()
                if low.endswith(".tgz") or low.endswith(".tar.gz"):
                    # 内层 svpnlog_*.tgz 为未加密 Zip
                    force = "zip" if low.endswith(".tgz") else None
                    ok, iout, err = extract_one(inner, outdir, None, force)
                    if not ok:
                        return False, result, err
                    result["extracted"].append(
                        {"archive": name, "out": iout, "level": 2})

    # --- 校验阶段 ---
    cnt = 0
    for entry in result["extracted"]:
        if os.path.isdir(entry["out"]):
            cnt += count_artifacts(entry["out"])
    result["artifact_count"] = cnt
    if result["extracted"] and cnt == 0:
        return False, result, "{} 下已解压但未发现任何产物文件".format(td)

    return True, result, None


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "_selftest":
        return _selftest()

    p = argparse.ArgumentParser(
        prog="normalize_logs.py",
        description="VDI 日志预处理一键脚本（建目录/下载/选包/解压/校验）",
    )
    p.add_argument("--log-type", action="append", default=[],
                   help="日志类型，可重复；与 --log-path 按顺序配对。取值（九大类）：终端日志/客户端日志、agent日志/虚拟机日志、qemu日志/平台日志、vdc日志/VDC日志、SBC日志、aspace日志、IOM日志")
    p.add_argument("--log-path", action="append", default=[],
                   help="日志路径（URL/本地压缩包/本地目录），多个用逗号分隔；可重复")
    p.add_argument("--fault-time", help="故障时间，用于多包选包，如 '2026-03-28 10:20~16:40'")
    p.add_argument("--workdir", default=".", help="工作目录（默认当前目录）")
    p.add_argument("--clean", action="store_true",
                   help="先清空已存在的类型目录（首次调用建议加；重跑慎用）")
    p.add_argument("--log-dir", default=LOG_DIR_NAME, help="日志根目录名（默认 case-logs；本框架主用 extract_case.py 的 data/<year>/<month>/<case_id>/）")
    args = p.parse_args()

    if not args.log_type:
        _emit("error", None, "至少需要一个 --log-type", "missing_log_type")
    if len(args.log_type) != len(args.log_path):
        _emit("error", None,
              "--log-type 数量({})与 --log-path 数量({})不一致".format(
                  len(args.log_type), len(args.log_path)), "arg_count_mismatch")

    workdir = os.path.abspath(args.workdir)
    log_dir = os.path.join(workdir, args.log_dir)
    try:
        os.makedirs(log_dir, exist_ok=True)
        for s in SUBDIRS:
            os.makedirs(os.path.join(log_dir, s), exist_ok=True)
    except OSError as exc:
        _emit("error", None, "创建日志目录失败：{}".format(exc), "mkdir_failed")

    types_result = []
    notes = []
    for lt, lp in zip(args.log_type, args.log_path):
        paths = [x for x in lp.split(",") if x.strip()]
        if not paths:
            _emit("error", None, "--log-path 为空：{}".format(lt), "empty_log_path")
        ok, res, err = process_type(lt, paths, log_dir, args.fault_time, args.clean)
        if not ok:
            _emit("error", {"types": types_result + [res] if res else types_result,
                            "log_dir": log_dir, "workdir": workdir},
                  err, "process_failed")
        types_result.append(res)
        notes.extend(res.get("notes", []))

    total = sum(t["artifact_count"] for t in types_result)
    _emit("ok", {"workdir": workdir, "log_dir": log_dir,
                 "types": types_result, "artifact_total": total},
          "完成：{} 个日志类型，共 {} 个解压产物文件".format(len(types_result), total))


def _selftest():
    """构造夹具，验证解压到同名子目录 + vdc 两级解压。"""
    import tempfile
    import zipfile
    import tarfile
    fails = []
    tmp = tempfile.mkdtemp(prefix="normlog_test_")
    try:
        # 通用类型：一个 tar.gz
        src = os.path.join(tmp, "src1")
        os.makedirs(os.path.join(src, "sf", "log"))
        with open(os.path.join(src, "sf", "log", "a.log"), "w") as fh:
            fh.write("x")
        arc = os.path.join(tmp, "term_20260902.tar.gz")
        with tarfile.open(arc, "w:gz") as tf:
            tf.add(src, arcname=".")
        # vdc 两级：外层加密 zip 内含 svpnlog_*.tgz（实为 zip）
        vinner = os.path.join(tmp, "v11")
        os.makedirs(os.path.join(vinner, "sf", "log"))
        with open(os.path.join(vinner, "sf", "log", "n.log"), "w") as fh:
            fh.write("v")
        inner_tgz = os.path.join(tmp, "svpnlog_1.2.3.4.tgz")
        with zipfile.ZipFile(inner_tgz, "w") as zf:
            for r, _d, fs in os.walk(vinner):
                for f in fs:
                    full = os.path.join(r, f)
                    zf.write(full, os.path.relpath(full, vinner))
        outer = os.path.join(tmp, "log_1.1.1.1_4430_20260902.tgz")
        with zipfile.ZipFile(outer, "w") as zf:
            zf.setpassword(b"greatsinfor")
            zf.write(inner_tgz, os.path.basename(inner_tgz))

        wd = os.path.join(tmp, "wd")
        os.makedirs(wd)
        ok, res, err = process_type("终端日志", [arc], os.path.join(wd, LOG_DIR_NAME), None, True)
        if not ok:
            fails.append("通用类型解压失败：" + str(err))
        else:
            for e in res["extracted"]:
                if "term_20260902" not in os.path.basename(e["out"]):
                    fails.append("通用类型未解压到同名子目录：" + e["out"])
            if res["artifact_count"] < 1:
                fails.append("通用类型产物计数为 0")

        ok, res, err = process_type("vdc日志", [outer], os.path.join(wd, LOG_DIR_NAME), None, True)
        if not ok:
            fails.append("vdc 解压失败：" + str(err))
        else:
            names = [os.path.basename(e["out"]) for e in res["extracted"]]
            if "log_1.1.1.1_4430_20260902" not in names:
                fails.append("vdc 外层未解压到同名子目录：" + str(names))
            if "svpnlog_1.2.3.4" not in names:
                fails.append("vdc 内层未解压到同名子目录（第二级缺失）：" + str(names))
            if res["artifact_count"] < 1:
                fails.append("vdc 产物计数为 0")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    if fails:
        _emit("error", {"failed": fails}, "自测失败", "selftest_failed")
    _emit("ok", {"passed": 4}, "自测通过（通用同名目录 / vdc 两级 / 产物计数）")


if __name__ == "__main__":
    main()
