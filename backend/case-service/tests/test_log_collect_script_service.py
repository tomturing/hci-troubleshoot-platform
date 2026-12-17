"""收集脚本库的纯函数边界测试。

只覆盖不依赖数据库的部分：基线快照扫描、文件名/内容校验、解释器推断、
引用识别。数据库版本化语义由路由集成测试覆盖（需要真实 session）。
"""

from __future__ import annotations

import pytest
from app.services.log_collect_script_service import (
    ARCH_ANY,
    ARCH_ARM,
    ARCH_X86,
    MAX_SCRIPT_BYTES,
    LogCollectScriptService,
    ScriptError,
    _items_reference,
    _variant_payload,
    baseline_content,
    baseline_scripts,
    infer_interpreter,
    looks_binary,
    normalize_arch,
    normalize_binary,
    normalize_content,
    normalize_payload,
    resolve_interpreter,
    sha256_of,
    validate_code,
)


def test_baseline_contains_reference_usable_scripts() -> None:
    """基线必须覆盖三个场景脚本与依赖，且只提供元数据（不含厂商源码）。"""
    scripts = baseline_scripts()
    for code in ("demo_check.py", "demo_network.sh", "demo_collect.py"):
        assert code in scripts, f"基线缺少 {code}"
        assert scripts[code].ref_usable, f"{code} 应可被 action=script 引用"
        assert scripts[code].interpreter in {"python", "bash"}
        # 源码不进入公开仓库：基线只能给元数据。
        assert baseline_content(code) is None


def test_demo_baseline_has_no_binary_and_no_content() -> None:
    """仓库内是虚构示例：不含二进制条目，也不含任何原文。"""
    rows = baseline_scripts()
    assert rows, "示例基线不能为空，否则界面无从展示"
    assert all(not row.binary for row in rows.values())
    assert all(baseline_content(code) is None for code in rows)


def test_validate_code_allows_subdir_but_rejects_traversal() -> None:
    """code 是相对 script/ 的路径：内置脚本住在 vs_script/ 等子目录里。"""
    for good in ("pl_disk_check.py", "dpcollect", "vs_script/vs_collect_upgrade_info.py", "tools/sub/x.sh"):
        assert validate_code(good) == good
    for bad in (
        "../x.py",
        "..",
        "",
        "-x.py",
        ".hidden",
        "/abs/x.py",
        "a/",
        "a//b.py",
        "a\\b.py",
        "a/b/c/d.py",
    ):
        with pytest.raises(ScriptError):
            validate_code(bad)


def test_normalize_content_rejects_empty_and_nul() -> None:
    with pytest.raises(ScriptError):
        normalize_content("   \n")
    with pytest.raises(ScriptError):
        normalize_content("echo a\x00b")
    with pytest.raises(ScriptError):
        normalize_content("x" * (MAX_SCRIPT_BYTES + 1))


def test_normalize_content_converts_crlf() -> None:
    """CRLF 必须归一：否则同一份内容在 Windows 编辑后摘要变化，任务证据无法比对。"""
    normalized = normalize_content("echo a\r\necho b\r\n")
    assert normalized == "echo a\necho b\n"
    assert sha256_of(normalized) == sha256_of("echo a\necho b\n")


def test_infer_interpreter_prefers_shebang() -> None:
    """shebang 是脚本自己声明的执行方式，后缀只是弱证据。

    后缀优先的旧实现会把「.sh 里其实是 python」判成 bash，且让无后缀脚本
    （插件里大量存在）无法表达真实解释器。
    """
    assert infer_interpreter("a.py", "#!/bin/bash") == "bash"
    assert infer_interpreter("a.sh", "#!/usr/bin/env python3") == "python"
    assert infer_interpreter("dpcollect", "#!/bin/bash\n") == "bash"
    assert infer_interpreter("custom", "#!/usr/bin/env python3\n") == "python"
    # 无 shebang 时退回后缀
    assert infer_interpreter("a.py", "print(1)") == "python"
    assert infer_interpreter("a.sh", "echo a") == "bash"
    # 无后缀无 shebang：默认 bash
    assert infer_interpreter("dpdoctor", "echo a") == "bash"


def test_resolve_interpreter_manual_wins_with_warning() -> None:
    interp, source, warnings = resolve_interpreter("a.sh", "#!/bin/bash\n", "python")
    assert (interp, source) == ("python", "manual")
    assert any("shebang" in item for item in warnings)


def test_resolve_interpreter_explains_default_and_conflicts() -> None:
    interp, source, warnings = resolve_interpreter("dpdoctor", "echo a")
    assert (interp, source) == ("bash", "default")
    assert any("无后缀" in item for item in warnings)

    interp, source, warnings = resolve_interpreter("a.sh", "#!/usr/bin/env python3\n")
    assert (interp, source) == ("python", "shebang")
    assert any("后缀" in item for item in warnings)

    with pytest.raises(ScriptError):
        resolve_interpreter("a.sh", "echo a", "perl")


def test_items_reference_only_matches_script_action() -> None:
    items = [
        {"action": "script", "path": "pl_a.py"},
        {"action": "copy", "path": "pl_a.py"},
        {"action": "script", "path": "pl_b.py"},
    ]
    assert _items_reference(items, "pl_a.py") is True
    assert _items_reference(items, "pl_c.py") is False
    assert _items_reference(None, "pl_a.py") is False


class _ExplodingSession:
    """任何查库都算失败：用于证明无脚本条目时校验不会触碰数据库。"""

    async def execute(self, *args, **kwargs):
        raise AssertionError("无 action=script 条目时不应查库")


async def test_assert_scenario_items_skips_db_without_script_items() -> None:
    service = LogCollectScriptService(_ExplodingSession())  # type: ignore[arg-type]
    items = [
        {"action": "copy", "path": "/sf/log/cluster/"},
        {"action": "spc", "path": "demo_network.sh"},
        {"action": "copy", "path": ""},
    ]
    assert await service.assert_scenario_items(items) == []
    assert items[1]["path"] == "demo_network.sh"


# ── 双架构变体（本次新增）────────────────────────────────────────────────────


def test_normalize_arch_accepts_common_spellings() -> None:
    """uname 在不同发行版给不同写法，漏一种就把能用的机器判成"缺变体"。"""
    assert normalize_arch("") == ARCH_ANY
    assert normalize_arch(None) == ARCH_ANY
    assert normalize_arch("any") == ARCH_ANY
    for value in ("aarch64", "arm64", "ARM64", " arm "):
        assert normalize_arch(value) == ARCH_ARM
    # 海光 C86 的 uname -m 也报 x86_64，天然归入这一档，不需要单独一档。
    for value in ("x86_64", "amd64", "x86-64", "X64"):
        assert normalize_arch(value) == ARCH_X86


def test_normalize_arch_rejects_unknown_instead_of_any() -> None:
    """不认识的架构必须报错：静默退回 any 会让管理员以为"传上了"。"""
    for value in ("mips64", "riscv64", "loongarch64"):
        with pytest.raises(ScriptError):
            normalize_arch(value)


def test_looks_binary_uses_hard_evidence_only() -> None:
    assert looks_binary(b"\x7fELF\x02\x01\x01\x00") is True
    assert looks_binary(b"#!/bin/sh\necho hi\n") is False
    # NUL 与非法 UTF-8 都不可能是有意义的脚本，属于硬证据。
    assert looks_binary(b"#!/bin/sh\x00\n") is True
    assert looks_binary(b"\xff\xfe\x00") is True
    assert looks_binary(b"") is False


def test_normalize_binary_never_touches_bytes() -> None:
    """ELF 里的 0x0D/0x0A 是普通字节，任何"顺手规整"都会让文件跑不起来。"""
    data = b"\x7fELF\r\n\x00\x0d\x0a"
    assert normalize_binary(data) == data


def test_normalize_payload_keeps_binary_and_normalizes_text() -> None:
    elf = b"\x7fELF\x02\x01\x00\x00"
    payload, is_binary = normalize_payload(elf)
    assert is_binary is True
    assert payload == elf

    padded, is_binary = normalize_payload("#!/bin/sh\r\necho a\r\n")
    assert is_binary is False
    assert padded == b"#!/bin/sh\necho a\n"


def test_variant_payload_encodes_binary_as_base64() -> None:
    """JSON 字符串装不下 ELF 任意字节：二进制只能走 base64。"""
    import base64

    class _Row:
        arch = ARCH_X86
        content = b"\x7fELF\x00\xff"
        content_sha256 = sha256_of(b"\x7fELF\x00\xff")
        content_bytes = 6
        revision = 1
        interpreter = "binary"
        binary = True

    payload = _variant_payload(_Row())
    assert "content" not in payload
    assert base64.b64decode(payload["content_b64"]) == b"\x7fELF\x00\xff"
    assert payload["binary"] is True
    assert payload["arch"] == ARCH_X86


@pytest.mark.asyncio
async def test_build_script_files_does_not_duplicate_binary_payload(monkeypatch) -> None:
    """二进制正文只在 variants 里编码一次：外层重复会让 WS 帧翻倍。

    双架构 8MiB 时，外层 + 两份 variants 共编码三次约为 32MiB，超过 bridge
    x/net 默认 32MiB 帧上限；只在 variants 里编码后可压到约 21.4MiB。
    """
    import base64

    x86 = b"\x7fELF\x02\x01" + b"x" * 100
    arm = b"\x7fELF\x02\x07" + b"a" * 100

    class _Row:
        def __init__(self, arch: str, content: bytes) -> None:
            self.code = "collector"
            self.arch = arch
            self.content = content
            self.content_sha256 = sha256_of(content)
            self.content_bytes = len(content)
            self.revision = 1
            self.interpreter = "binary"
            self.binary = True
            self.name = "collector"
            self.enabled = True

    latest = {
        ("collector", ARCH_X86): _Row(ARCH_X86, x86),
        ("collector", ARCH_ARM): _Row(ARCH_ARM, arm),
    }

    async def _fake_latest(self):
        return latest

    monkeypatch.setattr(LogCollectScriptService, "_latest_rows", _fake_latest)
    service = LogCollectScriptService(session=object())
    spc = [{"content": '[{"action":"script","path":"collector"}]'}]

    files = await service.build_script_files(spc)
    assert len(files) == 1
    entry = files[0]
    # 外层不再重复带 base64 正文
    assert "content_b64" not in entry
    assert entry["content"] == ""
    # 两份架构变体各带一份正文，解码后与原文逐字节一致
    assert len(entry["variants"]) == 2
    decoded = {v["arch"]: base64.b64decode(v["content_b64"]) for v in entry["variants"]}
    assert decoded[ARCH_X86] == x86
    assert decoded[ARCH_ARM] == arm
    # 同一份字节没有被编码两次：整条载荷里只出现两个 base64 字段
    blobs = [v for v in (entry.get("content_b64"),) if v]
    blobs += [v["content_b64"] for v in entry["variants"] if v.get("content_b64")]
    assert len(blobs) == 2


def test_script_max_size_is_8mib_for_text_and_binary() -> None:
    """单脚本上限 8MiB：文本与二进制同口径，精确边界通过、+1 拒绝。"""
    assert MAX_SCRIPT_BYTES == 8 * 1024 * 1024
    text = "x" * MAX_SCRIPT_BYTES
    assert len(normalize_content(text).encode("utf-8")) == MAX_SCRIPT_BYTES
    with pytest.raises(ScriptError):
        normalize_content("x" * (MAX_SCRIPT_BYTES + 1))

    binary = b"\x7fELF" + b"\x00" * (MAX_SCRIPT_BYTES - 4)
    assert len(normalize_binary(binary)) == MAX_SCRIPT_BYTES
    with pytest.raises(ScriptError):
        normalize_binary(binary + b"\x00")
