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
    _script_companion_codes,
    _variant_payload,
    baseline_content,
    baseline_scripts,
    infer_interpreter,
    looks_binary,
    md5_of,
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


def test_items_reference_matches_companion_for_wrapper_script() -> None:
    """场景只声明 asyscol.py，库里的配套二进制 asyscol 也算被引用与下发。"""
    items = [{"action": "script", "path": "asyscol.py"}]
    assert _items_reference(items, "asyscol.py") is True
    assert _items_reference(items, "asyscol") is True
    assert _items_reference(items, "asyscol-2.6.8") is False
    # 只有 action=script 才算脚本引用。
    assert _items_reference([{"action": "copy", "path": "asyscol.py"}], "asyscol") is False


def test_script_companion_codes_derives_same_dir_stem() -> None:
    assert _script_companion_codes("asyscol.py") == ["asyscol"]
    assert _script_companion_codes("nested/collect.py") == ["nested/collect"]
    assert _script_companion_codes("dpcollect") == []
    assert _script_companion_codes(".hidden.py") == []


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

    async def _fake_latest_meta(self, codes=None):
        if codes is None:
            return latest
        return {k: v for k, v in latest.items() if k[0] in set(codes)}

    async def _fake_load_contents(self, keys):
        return {
            (code, arch, rev): latest[(code, arch)].content
            for (code, arch, rev) in keys
            if (code, arch) in latest
        }

    monkeypatch.setattr(LogCollectScriptService, "_latest_meta_rows", _fake_latest_meta)
    monkeypatch.setattr(LogCollectScriptService, "_load_contents", _fake_load_contents)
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


@pytest.mark.asyncio
async def test_build_script_files_scans_extra_items_and_companion(monkeypatch) -> None:
    """未覆写的默认场景不下发 spc，也必须按快照条目扫描脚本与配套二进制。"""
    import base64

    elf = b"\x7fELF\x02\x01" + b"x" * 100

    class _Row:
        code = "asyscol"
        arch = ARCH_X86
        content = elf
        content_sha256 = sha256_of(elf)
        content_bytes = len(elf)
        revision = 1
        interpreter = "binary"
        binary = True
        name = "asyscol-2.6.8-1217-linux-amd64"
        enabled = True

    latest = {("asyscol", ARCH_X86): _Row()}

    async def _fake_latest_meta(self, codes=None):
        if codes is None:
            return latest
        return {k: v for k, v in latest.items() if k[0] in set(codes)}

    async def _fake_load_contents(self, keys):
        return {
            (code, arch, rev): latest[(code, arch)].content
            for (code, arch, rev) in keys
            if (code, arch) in latest
        }

    monkeypatch.setattr(LogCollectScriptService, "_latest_meta_rows", _fake_latest_meta)
    monkeypatch.setattr(LogCollectScriptService, "_load_contents", _fake_load_contents)
    service = LogCollectScriptService(session=object())
    files = await service.build_script_files(
        [],
        extra_items=[{"action": "script", "path": "asyscol.py", "interpreter": "python"}],
    )
    assert [item["code"] for item in files] == ["asyscol"]
    assert files[0]["binary"] is True
    assert base64.b64decode(files[0]["variants"][0]["content_b64"]) == elf


@pytest.mark.asyncio
async def test_assert_scenario_items_rejects_disabled_companion(monkeypatch) -> None:
    class _Row:
        code = "asyscol"
        arch = ARCH_X86
        enabled = False

    async def _fake_latest_meta(self, codes=None):
        return {("asyscol", ARCH_X86): _Row()}

    monkeypatch.setattr(LogCollectScriptService, "_latest_meta_rows", _fake_latest_meta)
    service = LogCollectScriptService(session=object())
    with pytest.raises(ScriptError) as exc:
        await service.assert_scenario_items([{"action": "script", "path": "asyscol.py"}])
    assert "配套" in str(exc.value)


@pytest.mark.asyncio
async def test_references_include_unmodified_default_snapshot_companion() -> None:
    """默认场景快照 asyscol.json 引用 asyscol.py，删除库中 asyscol 前必须能反查到。"""
    class _EmptyResult:
        def scalars(self):
            return self

        def all(self):
            return []

    class _EmptySession:
        async def execute(self, *_args, **_kwargs):
            return _EmptyResult()

    service = LogCollectScriptService(session=_EmptySession())  # type: ignore[arg-type]
    refs = await service.references("asyscol")
    assert {"kind": "default", "target": "asyscol", "revision": 0} in refs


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


# ── 版本历史：按 (script_id, arch, revision) 取版本 + 摘要展示 ──────────────────


class _FakeResult:
    def __init__(self, *, scalar=None, rows=None) -> None:
        self._scalar = scalar
        self._rows = rows or []

    def scalar_one_or_none(self):
        return self._scalar

    def scalars(self):
        return self

    def all(self):
        return list(self._rows)

    def first(self):
        return self._rows[0] if self._rows else None


class _FakeRevisionRow:
    def __init__(self, *, arch: str, revision: int, content: bytes, binary: bool) -> None:
        self.code = "asyscol"
        self.arch = arch
        self.revision = revision
        self.name = f"asyscol-{arch}"
        self.interpreter = "binary" if binary else "python"
        self.content = content
        self.content_sha256 = sha256_of(content)
        self.content_bytes = len(content)
        self.binary = binary
        self.change_note = "初始版本"
        self.source = "import"
        self.enabled = True
        self.created_by = "admin"
        self.created_at = None


class _FakeRevisionSession:
    """按编译后的绑定参数分派：把参数错位（arch 绑到 revision）直接暴露出来。"""

    def __init__(self, script_id, rows: list[_FakeRevisionRow]) -> None:
        self.script_id = script_id
        self.rows = rows
        self.statements: list[dict] = []

    async def execute(self, stmt):
        params = stmt.compile().params
        self.statements.append(params)
        if "code_1" in params:
            return _FakeResult(scalar=self.script_id)
        arch = next((value for key, value in params.items() if key.startswith("arch_")), None)
        revision = next((value for key, value in params.items() if key.startswith("revision_")), None)
        # 与真实 asyncpg 一样：revision 必须能按整型编码，否则直接抛错。
        if not isinstance(revision, int) or isinstance(revision, bool):
            raise TypeError("revision 参数必须是整数")
        matched = [row for row in self.rows if row.arch == arch and row.revision == revision]
        return _FakeResult(rows=matched)


@pytest.mark.asyncio
async def test_get_revision_binds_arch_and_revision_to_correct_columns() -> None:
    """按显式 arch 查看版本不能 500：之前 session.get 复合元组把类型顺序传反。"""
    import uuid as _uuid

    elf = b"\x7fELF\x02\x01\x01\x00binary"
    rows = [_FakeRevisionRow(arch=ARCH_X86, revision=1, content=elf, binary=True)]
    session = _FakeRevisionSession(_uuid.uuid4(), rows)
    service = LogCollectScriptService(session)  # type: ignore[arg-type]

    detail = await service.get_revision("asyscol", 1, ARCH_X86)

    assert detail is not None
    assert detail["arch"] == ARCH_X86
    assert detail["binary"] is True
    assert detail["content"] is None
    assert detail["content_md5"] == md5_of(elf)
    assert detail["content_sha256"] == sha256_of(elf)
    revision_params = [params for params in session.statements if "revision_1" in params]
    assert revision_params, "未发出按 revision 过滤的查询"
    for params in revision_params:
        assert isinstance(params["arch_1"], str)
        assert isinstance(params["revision_1"], int)


@pytest.mark.asyncio
async def test_get_revision_without_arch_falls_back_in_arch_order() -> None:
    """未指定架构时按 any → x86_64 → aarch64 取第一份，并返回对应摘要。"""
    import uuid as _uuid

    text = b"print('ok')\n"
    rows = [_FakeRevisionRow(arch=ARCH_X86, revision=2, content=text, binary=False)]
    session = _FakeRevisionSession(_uuid.uuid4(), rows)
    service = LogCollectScriptService(session)  # type: ignore[arg-type]

    detail = await service.get_revision("asyscol", 2)

    assert detail is not None
    assert detail["arch"] == ARCH_X86
    assert detail["content"] == "print('ok')\n"
    assert detail["content_md5"] == md5_of(text)
    # any 查不到才会继续尝试 x86_64；说明顺序是确定性的。
    queried_arches = [
        params["arch_1"] for params in session.statements if "arch_1" in params
    ]
    assert queried_arches[:2] == [ARCH_ANY, ARCH_X86]


@pytest.mark.asyncio
async def test_list_revisions_includes_md5_and_sha256_for_every_arch() -> None:
    """版本历史列表必须同时给出 MD5 与 SHA256，且在 DB 侧计算 md5 不拉回 content 原文。"""
    import uuid as _uuid

    x86 = b"\x7fELF-x86"
    arm = b"\x7fELF-arm"
    rows = [
        _FakeRevisionRow(arch=ARCH_X86, revision=1, content=x86, binary=True),
        _FakeRevisionRow(arch=ARCH_ARM, revision=1, content=arm, binary=True),
    ]
    for row in rows:
        row.content_md5 = md5_of(row.content)
    session = _FakeRevisionSession(_uuid.uuid4(), rows)
    captured_sql: list[str] = []

    async def _execute_all(stmt):
        compiled = stmt.compile()
        captured_sql.append(str(compiled))
        session.statements.append(compiled.params)
        return _FakeResult(rows=rows)

    session.execute = _execute_all  # type: ignore[method-assign]
    service = LogCollectScriptService(session)  # type: ignore[arg-type]

    revisions = await service.list_revisions("asyscol", ARCH_X86)

    by_arch = {item["arch"]: item for item in revisions}
    assert by_arch[ARCH_X86]["content_md5"] == md5_of(x86)
    assert by_arch[ARCH_X86]["content_sha256"] == sha256_of(x86)
    assert by_arch[ARCH_ARM]["content_md5"] == md5_of(arm)
    assert by_arch[ARCH_ARM]["content_sha256"] == sha256_of(arm)
    assert captured_sql and "md5(" in captured_sql[0].lower()


@pytest.mark.asyncio
async def test_save_rejects_unknown_code_instead_of_silent_create(monkeypatch) -> None:
    """编辑保存时若传入的 code 既不在基线也不在库中，必须拒绝而非静默新增。"""
    async def _fake_latest_meta(self, codes=None):
        return {}

    monkeypatch.setattr(LogCollectScriptService, "_latest_meta_rows", _fake_latest_meta)
    service = LogCollectScriptService(session=object())  # type: ignore[arg-type]
    with pytest.raises(ScriptError) as exc:
        await service.save(
            code="asyscol-2.6.9-1224-linux-amd64",
            content=b"\x7fELF\x02\x01\x01\x00",
            name="asyscol-2.6.9-1224-linux-amd64",
            interpreter=None,
            change_note="更新版本",
            actor="admin",
            trace_id="trace-1",
            arch=ARCH_X86,
        )
    assert exc.value.kind == "not_found"


@pytest.mark.asyncio
async def test_save_allows_new_arch_variant_for_existing_code(monkeypatch) -> None:
    """已有 x86_64 的脚本，在编辑态切到 aarch64 保存新变体必须放行。"""
    captured: dict = {}

    class _Row:
        code = "asyscol"
        arch = ARCH_X86
        revision = 1

    async def _fake_latest_meta(self, codes=None):
        return {("asyscol", ARCH_X86): _Row()}

    async def _fake_insert(self, code, **kwargs):
        captured["code"] = code
        captured.update(kwargs)
        return {"code": code, "arch": kwargs["arch"], "revision": 1}

    monkeypatch.setattr(LogCollectScriptService, "_latest_meta_rows", _fake_latest_meta)
    monkeypatch.setattr(LogCollectScriptService, "_insert", _fake_insert)
    service = LogCollectScriptService(session=object())  # type: ignore[arg-type]
    result = await service.save(
        code="asyscol",
        content=b"\x7fELF\x02\x01\x01\x00",
        name="asyscol-2.6.9-1224-linux-arm64",
        interpreter=None,
        change_note="新增 arm64 变体",
        actor="admin",
        trace_id="trace-2",
        arch=ARCH_ARM,
    )
    assert result["code"] == "asyscol"
    assert result["arch"] == ARCH_ARM
    assert captured["code"] == "asyscol"


@pytest.mark.asyncio
async def test_latest_meta_rows_defers_content_and_filters_by_codes() -> None:
    """元数据查询必须排除 bytea content 列，并支持按 code 过滤避免全表扫描。"""
    captured_sql: list[str] = []

    class _CaptureSession:
        async def execute(self, stmt):
            captured_sql.append(str(stmt.compile()))
            return _FakeResult(rows=[])

    service = LogCollectScriptService(_CaptureSession())  # type: ignore[arg-type]
    await service._latest_meta_rows(codes=["asyscol"])

    assert len(captured_sql) == 1
    sql = captured_sql[0].lower()
    select_clause = sql.split(" from ", 1)[0].removeprefix("select ").strip()
    selected_cols = {col.strip() for col in select_clause.split(",")}
    assert "log_collect_script.content" not in selected_cols
    assert "log_collect_script.content_sha256" in selected_cols
    assert "log_collect_script.code in" in sql
