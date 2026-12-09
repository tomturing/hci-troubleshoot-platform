"""上传页的归档尾部预检（2026-12-01）。

服务端收尾校验（process_upload.verify_zip_archive）只能在带宽花完之后拒收；
Q2026113000061 是客户把还在写入的 zip 传了一整轮才被同步侧 unzip 打回。
上传页的 static/js/zip_tail.js 用同一套判据在最贵的一步之前拦一次。

这里锁两件事：
1. 常量与服务端逐字一致（纯文本比对，不依赖 node，CI 上一定跑得到）；
2. 判据在真实文件上的结论与服务端一致（有 node 就真跑，没有则跳过并说明）。
"""

from __future__ import annotations

import io
import json
import re
import shutil
import struct
import subprocess
import zipfile
from pathlib import Path

import pytest

JS_PATH = Path(__file__).resolve().parents[2] / "static" / "js" / "zip_tail.js"

_JS_CONSTANTS = {
    "EOCD_MIN": 22,
    "EOCD_FULL": 56,
    "MAX_COMMENT": 65535,
    "UINT32_MAX": 0xFFFFFFFF,
    "UINT16_MAX": 0xFFFF,
}


def _zip_bytes(files: dict[str, str]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as zf:
        for name, content in files.items():
            zf.writestr(name, content)
    return buffer.getvalue()


def _zip64_bytes() -> bytes:
    """手工拼一个最小 zip64 归档：本地头 + zip64 EOCD + locator + EOCD。"""
    body = b"PK\x03\x04" + b"\x00" * 26
    zip64_eocd = b"PK\x06\x06" + struct.pack("<Q", 44) + struct.pack("<HHII", 45, 45, 0, 0)
    zip64_eocd += struct.pack("<QQQQ", 1, 1, 0, len(body))
    locator = b"PK\x06\x07" + struct.pack("<IQI", 0, len(body), 1)
    eocd = b"PK\x05\x06" + struct.pack(
        "<HHHHIIH", 0, 0, 0xFFFF, 0xFFFF, 0xFFFFFFFF, 0xFFFFFFFF, 0
    )
    return body + zip64_eocd + locator + eocd


# --------------------------------------------------------------------------
# 1. 常量对齐：不需要 node 也能在 CI 上发现两端漂移
# --------------------------------------------------------------------------


def test_js_constants_match_server(log_server_env):
    """JS 判据的边界值必须与服务端一致，否则会出现"客户端放行、服务端拒收"。"""
    process_mod = log_server_env["process_mod"]
    source = JS_PATH.read_text(encoding="utf-8")

    for name, value in _JS_CONSTANTS.items():
        expected = getattr(process_mod, f"ZIP_{name}")
        pattern = rf"var {name} = (0x[0-9A-Fa-f]+|\d+);"
        found = re.search(pattern, source)
        assert found, f"zip_tail.js 缺少常量 {name}"
        assert int(found.group(1), 0) == expected, f"{name} 与服务端不一致"

    tail = re.search(r"var TAIL_BYTES = (.+);", source)
    assert tail, "zip_tail.js 缺少 TAIL_BYTES"
    expression = re.sub(r"\s+", " ", tail.group(1)).strip()
    # 尾部窗口必须覆盖"EOCD + 最长注释"，并且至少留出 zip64 定位记录的空间
    assert expression == "EOCD_MIN + MAX_COMMENT + 128", (
        f"TAIL_BYTES 表达式变了（{expression}），"
        "请同步确认窗口仍 >= EOCD + 最大注释 + zip64 记录"
    )


def test_js_signatures_match_server(log_server_env):
    """四个签名的字节序列也必须一致。"""
    process_mod = log_server_env["process_mod"]
    source = JS_PATH.read_text(encoding="utf-8")
    # 把文件里所有 0xNN 字面量按出现顺序拼成一串十六进制，再逐个签名查找
    stream = "".join(re.findall(r"0x([0-9A-Fa-f]{2})", source)).lower()
    for name in ("ZIP_EOCD_SIG", "ZIP64_EOCD_SIG", "ZIP64_LOCATOR_SIG", "ZIP_LOCAL_SIGS"):
        raw = getattr(process_mod, name)
        needles = raw if isinstance(raw, tuple) else (raw,)
        for needle in needles:
            assert needle.hex() in stream, f"{name} 的字节序列在 zip_tail.js 中找不到：{needle!r}"


# --------------------------------------------------------------------------
# 2. 判据一致性：真实文件上跑 node，与服务端结论对拍
# --------------------------------------------------------------------------

_HARNESS = r"""
const fs = require('fs');
const mod = require(process.argv[2]);
const cases = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));

function shortReader() {
  // 头读命中 zip 签名，尾部读取被截短：模拟"文件仍在写入"
  return async (start, end) => {
    if (start === 0) return new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
    const len = Math.max(0, Math.min(16, end - start));
    return new Uint8Array(len);
  };
}

(async () => {
  const out = {};
  for (const item of cases) {
    let read = shortReader();
    let size = item.size;
    let fd = null;
    if (item.path) {
      fd = fs.openSync(item.path, 'r');
      size = fs.fstatSync(fd).size;
      read = async (start, end) => {
        const len = Math.max(0, end - start);
        const buf = Buffer.alloc(len);
        const n = fs.readSync(fd, buf, 0, len, start);
        return new Uint8Array(buf.subarray(0, n));
      };
    }
    try {
      out[item.name] = await mod.inspectZipTail({ size, read });
    } catch (e) {
      out[item.name] = { threw: String((e && e.message) || e) };
    }
    if (fd !== null) fs.closeSync(fd);
  }
  process.stdout.write(JSON.stringify(out));
})();
"""


@pytest.fixture(scope="module")
def node_bin():
    binary = shutil.which("node")
    if binary is None:
        pytest.skip("未安装 node，跳过 JS 判据对拍（常量对齐测试仍已覆盖漂移）")
    return binary


def _run_js(node, tmp_path, files: dict[str, bytes], synthetic: list[dict]):
    harness = tmp_path / "harness.cjs"
    harness.write_text(_HARNESS, encoding="utf-8")

    cases = []
    for name, payload in files.items():
        path = tmp_path / name
        path.write_bytes(payload)
        cases.append({"name": name, "path": str(path)})
    cases.extend(synthetic)

    manifest = tmp_path / "cases.json"
    manifest.write_text(json.dumps(cases), encoding="utf-8")

    proc = subprocess.run(
        [node, str(harness), str(JS_PATH), str(manifest)],
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert proc.returncode == 0, f"node 执行失败: {proc.stderr}"
    return json.loads(proc.stdout)


def test_js_matches_server_verdicts(node_bin, tmp_path, log_server_env):
    """同一批 fixture，客户端判据与服务端判据必须给出同样的结论。"""
    process_mod = log_server_env["process_mod"]

    good = _zip_bytes({"a.log": "x" * 256, "b.log": "y"})
    truncated = good[: max(64, len(good) * 2 // 3)]
    mismatch = bytearray(_zip_bytes({"a.log": "x" * 64}))
    eocd_index = mismatch.rfind(b"PK\x05\x06")
    cd_offset = struct.unpack("<I", bytes(mismatch[eocd_index + 16:eocd_index + 20]))[0]
    mismatch[eocd_index + 16:eocd_index + 20] = struct.pack("<I", cd_offset + 7)

    multi_disk = bytearray(_zip_bytes({"a.log": "x" * 64}))
    eocd_index = multi_disk.rfind(b"PK\x05\x06")
    multi_disk[eocd_index + 4:eocd_index + 6] = struct.pack("<H", 1)

    files = {
        "good.zip": good,
        "truncated.zip": truncated,
        "cdmismatch.zip": bytes(mismatch),
        "multidisk.zip": bytes(multi_disk),
        "zip64.zip": _zip64_bytes(),
        "empty.zip": b"PK\x05\x06" + b"\x00" * 18,
        "tiny.zip": b"PK\x03\x04" + b"\x00" * 6,
        "tar-in-disguise.zip": b"not-a-zip-but-maybe-a-tar" * 10,
    }
    result = _run_js(
        node_bin, tmp_path, files,
        [{"name": "still-writing.zip", "size": 1_000_000, "synthetic": "short_read"}],
    )

    assert result["good.zip"]["ok"] is True
    assert result["good.zip"]["entries"] == 2
    assert process_mod.verify_zip_archive(tmp_path / "good.zip") == 2

    assert result["zip64.zip"]["ok"] is True
    assert result["zip64.zip"]["entries"] == 1
    assert process_mod.verify_zip_archive(tmp_path / "zip64.zip") == 1

    assert result["tar-in-disguise.zip"]["ok"] is True
    assert result["tar-in-disguise.zip"]["kind"] == "not_zip"
    assert process_mod.verify_zip_archive(tmp_path / "tar-in-disguise.zip") is None

    for name in ("truncated.zip", "cdmismatch.zip", "multidisk.zip", "empty.zip", "tiny.zip"):
        assert result[name]["ok"] is False, f"{name} 应该被客户端判据拦下"
        with pytest.raises(ValueError):
            process_mod.verify_zip_archive(tmp_path / name)

    assert result["truncated.zip"]["kind"] == "no_eocd"
    assert result["cdmismatch.zip"]["kind"] == "cd_mismatch"
    assert result["multidisk.zip"]["kind"] == "multi_disk"
    assert result["empty.zip"]["kind"] == "empty_entry"
    assert result["tiny.zip"]["kind"] == "too_small"
    assert result["still-writing.zip"]["kind"] == "short_read"


def test_js_failure_messages_are_actionable(node_bin, tmp_path):
    """失败文案要能让现场自己判断"等写完再传"，而不是只报个错误码。"""
    harness = tmp_path / "msg.cjs"
    harness.write_text(
        "const mod = require(process.argv[2]);"
        "process.stdout.write(JSON.stringify({"
        "eocd: mod.describeFailure({ok:false, kind:'no_eocd', detail:''}),"
        "random: mod.describeFailure({ok:false, kind:'xyz'})"
        "}));",
        encoding="utf-8",
    )
    proc = subprocess.run(
        [node_bin, str(harness), str(JS_PATH)],
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert proc.returncode == 0, proc.stderr
    payload = json.loads(proc.stdout)
    assert "中央目录" in payload["eocd"]
    assert "xyz" in payload["random"]


# --------------------------------------------------------------------------
# 3. 服务端留痕：客户端结论要能在会话里查到（forced 是审计事件）
# --------------------------------------------------------------------------


def test_init_upload_records_zip_precheck(log_server_env):
    client = log_server_env["client"]
    case_id = "Q2026120100003"
    sha256 = "a" * 64
    headers = log_server_env["write_headers"](
        case_id,
        filename=f"{case_id}.zip",
        channel="p1_ticket",
        permissions=["upload"],
        expected_sha256=sha256,
    )
    resp = client.post(
        "/init_upload",
        data={
            "filename": f"{case_id}.zip",
            "file_size": "1024",
            "sha256": sha256,
            "zip_precheck": "forced",
        },
        headers=headers,
        content_type="multipart/form-data",
    )
    assert resp.status_code == 200, resp.get_data(as_text=True)
    sessions = list(log_server_env["session_dir"].glob("*.json"))
    assert len(sessions) == 1
    payload = json.loads(sessions[0].read_text(encoding="utf-8"))
    assert payload["zip_precheck"] == "forced"
    # 写口会话必须带上票据绑定与声明摘要（SRC-2026-6674）
    assert payload["declared_sha256"] == sha256
    assert payload["auth_case_id"] == case_id
    assert payload["allow_replace"] is False


def test_init_upload_sanitizes_zip_precheck(log_server_env):
    """任意字符串不能直接落进会话字段。"""
    client = log_server_env["client"]
    case_id = "Q2026120100004"
    sha256 = "b" * 64
    headers = log_server_env["write_headers"](
        case_id,
        filename=f"{case_id}.zip",
        channel="p1_ticket",
        permissions=["upload"],
        expected_sha256=sha256,
    )
    resp = client.post(
        "/init_upload",
        data={
            "filename": f"{case_id}.zip",
            "file_size": "1024",
            "sha256": sha256,
            "zip_precheck": "<script>alert(1)</script>",
        },
        headers=headers,
        content_type="multipart/form-data",
    )
    assert resp.status_code == 200, resp.get_data(as_text=True)
    sessions = list(log_server_env["session_dir"].glob("*.json"))
    assert len(sessions) == 1
    payload = json.loads(sessions[0].read_text(encoding="utf-8"))
    assert payload["zip_precheck"] == "unknown"
