"""日志收集「收集脚本」库服务。

第一性原理与默认场景完全同构：

- ``data/script_catalog/`` 是随镜像发布的**平台默认快照**（从 HCI 插件
  acli 日志收集插件的脚本目录），只读，运行期不变；
- 数据库 ``log_collect_script`` 只存**被改过的脚本**与**平台新增脚本**，
  恢复默认 = 删除该 code 的全部行，退回快照；
- 任务下发时只下发"被覆写过/平台新增"的脚本：未改动的内置脚本本来就在节点上，
  下发它只会制造无意义的写盘与还原风险（与默认场景"未覆写即零行为变化"一致）。

与默认场景的唯一差别是版本：脚本必须保留每一版原文。默认场景单主键只留最新版，
脚本用 ``(script_id, arch, revision)``，历史任务才能回放"当时节点上跑的是哪一版脚本"。

架构维度（``arch``）来自 HCI 的真实形态：同一套 HCI 有 x86_64（含海光 C86，
``uname -m`` 也报 x86_64）与 aarch64 两种架构。同一个脚本名可能带原生二进制，
必须能同时持有两个架构的两份字节，下发时按**目标节点**的架构选对那一份。

为什么架构是变体维度而不是文件名的一部分：节点上 acli 只按 ``script/<code>``
读文件，把架构拼进 code 会让场景清单里的 path 写死成某个架构，混部集群直接失效。

安全边界（服务端与 bridge 双侧校验，缺一不可）：

1. ``code`` 是节点上的文件路径，最多三层子目录，禁止 ``/`` 开头、``..`` 与反斜杠；
2. 顶层文件才能被场景引用（spc 的 ``action=script`` 的 path 不允许斜杠）；
3. 单文件字节上限 8MB（文本与二进制同口径）；
4. 文本只接受 UTF-8；二进制（ELF 等）只允许导入、不可在线编辑；
5. 文本内容禁止 NUL，CRLF 归一化为 LF（保证 sha256 与节点写入内容稳定）。
"""

from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
import re
import uuid
from collections.abc import Iterable
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy import delete, func, select, tuple_, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import defer

from ..models.log_collect import (
    LogCollectCustomScenario,
    LogCollectDefaultScenario,
    LogCollectScript,
)

logger = logging.getLogger(__name__)

# 真实基线清单由环境注入（生产环境指向设备探测产出的清单）；
# 仓库内只保留 demo 摘要，避免把厂商脚本清单与指纹固化进公开仓库。
BASELINE_ENV = "LOG_COLLECT_SCRIPT_BASELINE_INDEX"

# 基线只保存元数据（文件名/解释器/摘要/大小），不保存脚本原文。
#
# 为什么：本仓库是公开仓库，而 acli 插件的 script 目录是厂商专有代码
# （随插件版本分发，含厂商标识与内部实现）。平台只需要知道"节点上应该有什么"，
# 内容在编辑时由管理员导入，绝不把厂商源码复制进仓库/镜像。
BASELINE_INDEX = Path(__file__).resolve().parent.parent / "data" / "script_catalog" / "index.json"

# 1.84MB 的 tierd.check 已接近上限；8MB 留出编辑余量（现场已有 >6MB 单脚本），同时挡住误传大文件。
MAX_SCRIPT_BYTES = 8 * 1024 * 1024
MAX_NAME_LENGTH = 64
MAX_NOTE_LENGTH = 200

# code 是相对插件 script/ 目录的路径，服务端必须先按同一口径收窄。
# 为什么允许子目录：插件自带脚本并不全在顶层——内置采集脚本就在 vs_script/ 等
# 子目录里，只认单层文件名等于「永远改不了这些脚本」。总长仍限 64（与库表列一致），
# 段数限 3，且每段都必须以字母/数字开头，从而天然排除绝对路径、空段与 ".."。
CODE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]*(?:/[A-Za-z0-9][A-Za-z0-9_.-]*){0,2}$")
MAX_CODE_LENGTH = 64
MAX_CODE_DEPTH = 3

INTERPRETERS = {"python", "bash"}

# 架构维度取值。
#
# ``any`` 表示与架构无关（全部现存文本脚本都是 any）；``x86_64`` / ``aarch64``
# 是架构专属二进制变体。取值与 bridge 的 parseTargetArch 输出完全一致——桥按
# `uname -m` 归一成这两个值后再匹配变体，两边口径不同就会出现"明明传了却匹配不上"。
ARCH_ANY = "any"
ARCH_X86 = "x86_64"
ARCH_ARM = "aarch64"
ARCHES = (ARCH_ANY, ARCH_X86, ARCH_ARM)
# 可被显式声明的架构变体（any 是缺省语义，不接受手选）。
ARCH_VARIANTS = (ARCH_X86, ARCH_ARM)

# 二进制判定的前哨字节数：ELF 魔数足以定性，不需要扫全文。
_BINARY_PROBE_BYTES = 8192
_ELF_MAGIC = b"\x7fELF"


class ScriptError(ValueError):
    """脚本内容、文件名或状态不合法。"""

    def __init__(self, message: str, kind: str = "invalid") -> None:
        super().__init__(message)
        # kind 只用于路由映射 HTTP 状态，不进入平台错误码目录（那是 bridge 运行时错误）。
        self.kind = kind


@dataclass(frozen=True)
class BaselineScript:
    """一份随镜像发布的脚本快照。"""

    code: str
    name: str
    interpreter: str
    content_bytes: int
    sha256: str
    binary: bool
    # 只有顶层文本文件才能被 spc 的 action=script 引用。
    ref_usable: bool


@dataclass
class ScriptVariantView:
    """同一 code 下某个架构变体的元数据（不含正文）。"""

    arch: str
    revision: int
    name: str
    interpreter: str
    content_bytes: int
    content_sha256: str
    binary: bool
    enabled: bool
    customized: bool
    source: str
    updated_at: str | None = None
    change_note: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)


def sha256_of(data: str | bytes) -> str:
    """内容摘要的唯一实现：保存、试算、下发证据三处必须同源。"""
    raw = data.encode("utf-8") if isinstance(data, str) else data
    return hashlib.sha256(raw).hexdigest()


def md5_of(data: str | bytes) -> str:
    """MD5 摘要：供版本历史展示与现场 md5sum 对账，与 content_sha256 同源计算。"""
    raw = data.encode("utf-8") if isinstance(data, str) else data
    return hashlib.md5(raw, usedforsecurity=False).hexdigest()


# 内部沿用短名，避免几十处调用点噪声。
_sha256 = sha256_of


def normalize_arch(raw: str | None) -> str:
    """把任意架构写法收敛成 ``any`` / ``x86_64`` / ``aarch64``。

    与 bridge ``parseTargetArch`` 同口径：``uname -m`` 在不同发行版与容器里会给出
    ``x86_64`` / ``amd64`` / ``aarch64`` / ``arm64``，漏掉任一种写法都会把"能用的
    机器"判成"没有对应变体"。海光 C86 的 ``uname -m`` 也报 ``x86_64``（实测），
    因此天然归入 x86_64 变体，不需要单独一档。

    非法值一律报错而不是退回 any：静默退回会让管理员以为"传上了"，
    实际下发的却是架构无关内容。
    """
    value = (raw or "").strip().lower()
    if not value or value == ARCH_ANY:
        return ARCH_ANY
    if value in ("aarch64", "arm64", "arm"):
        return ARCH_ARM
    if value in ("x86_64", "amd64", "x86-64", "x64"):
        return ARCH_X86
    raise ScriptError(f"不支持的架构：{raw}（只支持 x86_64 / aarch64）", "invalid")


def looks_binary(data: bytes, code: str = "") -> bool:
    """判断内容是不是二进制。

    只做两类确定性判定，不做启发式猜测：
    1. ELF 魔数：插件里真正的原生程序都是 ELF，命中即定性；
    2. UTF-8 解码失败或含 NUL：这两者都不可能是有意义的脚本文本。

    为什么不在"看起来像乱码"上做文章：把一份合法 UTF-8 文本误判成二进制，
    会让管理员永远无法在线编辑它；反之把 ELF 当文本存，写盘后是坏文件。
    只有这两类硬证据才允许下结论。
    """
    if not data:
        return False
    if data[:4] == _ELF_MAGIC:
        return True
    probe = data[:_BINARY_PROBE_BYTES]
    if b"\x00" in probe:
        return True
    try:
        probe.decode("utf-8")
    except UnicodeDecodeError:
        return True
    return False


def shebang_interpreter(content: str | None) -> str | None:
    """取 shebang 声明的解释器；没有 shebang 返回 None。

    为什么 shebang 优先于后缀：节点上真正决定"谁来执行"的是解释器参数，而 shebang
    是脚本自己声明的执行方式。插件目录里大量脚本没有后缀（dpcollect、dpdoctor、
    lmt_collect_info），只认后缀会让它们要么导不进来、要么被猜成 bash 跑错。
    """
    if not content:
        return None
    first = content.split("\n", 1)[0].strip()
    if not first.startswith("#!"):
        return None
    lowered = first.lower()
    if "python" in lowered:
        return "python"
    if "bash" in lowered or lowered.endswith("/sh") or " sh" in lowered:
        return "bash"
    return None


def suffix_interpreter(code: str) -> str | None:
    """按后缀判断；无后缀或未知后缀返回 None。"""
    lowered = code.lower()
    if lowered.endswith(".sh") or lowered.endswith(".bash"):
        return "bash"
    if lowered.endswith(".py"):
        return "python"
    return None


def detect_interpreter(code: str, content: str | None = None) -> tuple[str, str]:
    """返回 (解释器, 判定依据)：shebang → suffix → default(bash)。

    后缀与 shebang 冲突时以 shebang 为准，由调用方提示而不是拒绝：拒绝会让
    "内容是对的、名字带错后缀"的文件完全没法入库，而 shebang 才是执行事实。
    """
    from_shebang = shebang_interpreter(content)
    if from_shebang:
        return from_shebang, "shebang"
    from_suffix = suffix_interpreter(code)
    if from_suffix:
        return from_suffix, "suffix"
    return "bash", "default"


def infer_interpreter(code: str, content: str | None = None) -> str:
    """兼容入口：只取判定结果，不关心依据。"""
    return detect_interpreter(code, content)[0]


def resolve_interpreter(
    code: str,
    content: str | None,
    explicit: str | None = None,
) -> tuple[str, str, list[str]]:
    """确定最终下发的解释器，返回 (解释器, 依据, 提示)。

    手选值优先（管理端显式声明就是最终事实），但不静默吞掉矛盾：
    与 shebang/后缀不一致时给提示，让"为什么节点按 X 跑"在界面上可解释。
    """
    detected, source = detect_interpreter(code, content)
    chosen = (explicit or "").strip().lower() or detected
    if chosen not in INTERPRETERS:
        raise ScriptError("解释器只支持 python / bash", "invalid")
    warnings: list[str] = []
    from_shebang = shebang_interpreter(content)
    if from_shebang and chosen != from_shebang:
        warnings.append(f"已按手选使用 {chosen}，与 shebang 声明的 {from_shebang} 不一致，节点会按 {chosen} 执行")
    from_suffix = suffix_interpreter(code)
    if not explicit and from_shebang and from_suffix and from_shebang != from_suffix:
        warnings.append(f"文件后缀指向 {from_suffix}，但 shebang 是 {from_shebang}，已按 shebang 使用 {from_shebang}")
    if not explicit and source == "default":
        warnings.append("无后缀且无 shebang，默认按 bash 执行；若内容是 Python 请手动选择解释器")
    return chosen, (source if not explicit else "manual"), warnings


@lru_cache(maxsize=1)
def _load_baseline() -> tuple[dict[str, BaselineScript], str]:
    """读基线元数据索引，返回 (code -> 元数据, 来源)。

    来源优先级：环境变量 ``LOG_COLLECT_SCRIPT_BASELINE_INDEX`` → 仓库内 demo 清单。
    为什么允许环境覆盖：真实脚本清单与摘要属于设备侧事实，随 HCI 版本变化，
    既不该固化进公开仓库，也不该随镜像发布（不同设备版本内容不同）。
    子目录条目（``vs_script/...``）同样可被引用与覆写：code 就是相对 ``script/``
    的路径。是否可引用由清单里的 ``ref_usable`` 决定（二进制/附件为 false）。
    """
    scripts: dict[str, BaselineScript] = {}
    override = os.environ.get(BASELINE_ENV, "").strip()
    path = Path(override) if override else BASELINE_INDEX
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        logger.warning("log_collect.script_baseline_missing file=%s", path)
        return scripts, "missing"
    for item in payload.get("scripts", []):
        code = str(item.get("code") or "").strip()
        if not code:
            continue
        scripts[code] = BaselineScript(
            code=code,
            name=str(item.get("name") or code),
            interpreter=str(item.get("interpreter") or infer_interpreter(code, None)),
            content_bytes=int(item.get("bytes") or 0),
            sha256=str(item.get("sha256") or ""),
            binary=bool(item.get("binary")),
            ref_usable=bool(item.get("ref_usable")),
        )
    return scripts, str(payload.get("kind") or ("env" if override else "demo"))


def baseline_scripts() -> dict[str, BaselineScript]:
    return _load_baseline()[0]


def baseline_source() -> str:
    """基线来源：demo（仓库示例）/ env（环境注入）/ missing（两者都没有）。"""
    return _load_baseline()[1]


def baseline_content(code: str) -> str | None:
    """内置脚本原文不进入平台：始终返回 None。

    管理端编辑内置脚本时必须由管理员提供内容（导入/粘贴），
    这也保证"节点跟随平台下发"的前提是平台真的下发过内容。
    """
    return None


def normalize_content(content: str) -> str:
    """归一化文本换行并做最小安全校验。"""
    if content is None:
        raise ScriptError("脚本内容不能为空")
    raw = content.replace("\r\n", "\n").replace("\r", "\n")
    if not raw.strip():
        raise ScriptError("脚本内容不能为空")
    if "\x00" in raw:
        raise ScriptError("脚本内容不能包含空字符")
    size = len(raw.encode("utf-8"))
    if size > MAX_SCRIPT_BYTES:
        raise ScriptError(f"脚本过大：{size} 字节（上限 {MAX_SCRIPT_BYTES}）")
    return raw


def normalize_binary(content: bytes) -> bytes:
    """二进制内容只做体积校验，**绝不改动字节**。

    为什么不能像文本那样归一化换行：ELF 的机器码里 0x0D/0x0A 是普通字节，
    任何"顺手规整"都会让文件与厂商原件不等价，节点上直接 exec format error。
    摘要按原始字节计算，正是为了让"平台存的"和"节点跑的"能被逐字节对比。
    """
    if not content:
        raise ScriptError("脚本内容不能为空")
    size = len(content)
    if size > MAX_SCRIPT_BYTES:
        raise ScriptError(f"脚本过大：{size} 字节（上限 {MAX_SCRIPT_BYTES}）")
    return bytes(content)


def normalize_payload(content: str | bytes, *, binary: bool | None = None) -> tuple[bytes, bool]:
    """把待保存内容收敛成 (字节, 是否二进制)。

    - 文本：CRLF→LF 归一化后按 UTF-8 编码（保证同一内容摘要稳定）；
    - 二进制：原样保留，不做任何字节级改动。

    ``binary`` 为 None 时自动判定；显式给出时以调用方为准，但会复核——
    把 ELF 声明成文本会在桥侧 `utf8.ValidString` 处被拒，越早报错定位越清楚。
    """
    if isinstance(content, bytes):
        decided = looks_binary(content) if binary is None else bool(binary)
        if not decided:
            try:
                text = content.decode("utf-8")
            except UnicodeDecodeError as exc:
                raise ScriptError("脚本不是合法的 UTF-8 文本，请按二进制导入") from exc
            return normalize_content(text).encode("utf-8"), False
        return normalize_binary(content), True

    decided = looks_binary(content.encode("utf-8")) if binary is None else bool(binary)
    if decided:
        raise ScriptError("脚本内容是二进制，请用「导入二进制」通道上传", "invalid")
    return normalize_content(content).encode("utf-8"), False


def validate_code(code: str) -> str:
    """校验脚本相对路径（可含最多两层子目录）。

    拒绝项都是"拼进 shell 命令后能改路径语义"的形态：绝对路径、``..``、反斜杠、
    空段、尾随斜杠。允许子目录是因为插件内置脚本本来就住在 ``vs_script/`` 等子目录，
    平台要覆写它们就必须能表达同一路径。
    """
    raw = (code or "").strip()
    if not raw:
        raise ScriptError("脚本文件名不能为空")
    if len(raw) > MAX_CODE_LENGTH:
        raise ScriptError(f"脚本路径过长：{len(raw)}（上限 {MAX_CODE_LENGTH} 个字符）")
    if raw.startswith("/") or raw.endswith("/"):
        raise ScriptError("脚本路径必须是相对路径：不能以 / 开头或结尾")
    if "\\" in raw:
        raise ScriptError("脚本路径不允许反斜杠，请用 / 分隔目录")
    if ".." in raw:
        raise ScriptError("脚本路径不允许 .. 或含连续点号的目录穿越")
    if not CODE_RE.match(raw):
        raise ScriptError("脚本路径只允许字母、数字、下划线、点、短横线，用 / 分隔目录（最多三层）")
    return raw


class LogCollectScriptService:
    """脚本库读写。所有写操作只落数据库，节点文件由 bridge 在下发时写入。"""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    # ---------- 读取 ----------

    async def _latest_meta_rows(
        self, codes: Iterable[str] | None = None
    ) -> dict[tuple[str, str], LogCollectScript]:
        """仅查询各 ``(code, arch)`` 最新版本的元数据（**不加载 content 大字段**）。

        为什么必须 defer(content)：脚本库单文件可达 8MiB，保存/列表/启停/校验
        全都不需要字节正文。旧实现 ``select(LogCollectScript)`` 会把整张表所有
        历史版本的 bytea 从 PostgreSQL TOAST 全量解压并拉回 Python 内存，
        保存一次 6MB 二进制（写前查一次 + 写后刷列表一次）动辄耗时数十秒。
        """
        stmt = select(LogCollectScript).options(defer(LogCollectScript.content))
        if codes is not None:
            code_list = list(dict.fromkeys(str(c) for c in codes if c))
            if not code_list:
                return {}
            stmt = stmt.where(LogCollectScript.code.in_(code_list))
        result = await self.session.execute(stmt)
        rows = list(result.scalars().all())
        latest: dict[tuple[str, str], LogCollectScript] = {}
        for row in rows:
            key = (row.code, row.arch)
            current = latest.get(key)
            if current is None or int(row.revision) > int(current.revision):
                latest[key] = row
        return latest

    async def _latest_rows(self) -> dict[tuple[str, str], LogCollectScript]:
        """兼容入口：保留给旧调用方；内部逻辑统一走 ``_latest_meta_rows``。"""
        return await self._latest_meta_rows()

    async def _load_contents(
        self, keys: Iterable[tuple[str, str, int]]
    ) -> dict[tuple[str, str, int], bytes]:
        """按 ``(code, arch, revision)`` 精确批量读取 ``content`` 正文。

        仅在真正需要下发字节时调用，杜绝顺带拉取历史版本或未引用脚本的 bytea。
        """
        key_list = list(dict.fromkeys(keys))
        if not key_list:
            return {}
        result = await self.session.execute(
            select(
                LogCollectScript.code,
                LogCollectScript.arch,
                LogCollectScript.revision,
                LogCollectScript.content,
            ).where(
                tuple_(
                    LogCollectScript.code,
                    LogCollectScript.arch,
                    LogCollectScript.revision,
                ).in_(key_list)
            )
        )
        return {
            (row.code, row.arch, int(row.revision)): bytes(row.content or b"")
            for row in result.all()
        }

    async def list_scripts(self, *, full: bool = False) -> list[dict[str, Any]]:
        """基线快照 + 平台覆写/新增合并后的列表。

        ``customized=False`` 的行内容来自基线；``customized=True`` 的行内容来自库。

        一个 code 现在可能有多个架构变体，但界面上的「一行」仍然是一个 code：
        变体挂在 ``variants`` 里，顶层字段取「主变体」（any 优先，其次按架构名稳定排序）。
        为什么不拆成多行：管理员的心智是「这个脚本有没有配齐两个架构」，
        拆行会让人误以为是两个不同脚本，且场景引用只需要写一个 path。
        """
        latest = await self._latest_meta_rows()
        baseline = baseline_scripts()
        by_code: dict[str, list[LogCollectScript]] = {}
        for (code, _arch), row in latest.items():
            by_code.setdefault(code, []).append(row)

        items: list[dict[str, Any]] = []

        def variant_view(code: str, row: LogCollectScript) -> dict[str, Any]:
            return {
                "arch": row.arch,
                "revision": int(row.revision),
                "name": row.name,
                "interpreter": row.interpreter,
                "content_bytes": int(row.content_bytes),
                "content_sha256": row.content_sha256,
                "binary": bool(row.binary),
                "enabled": bool(row.enabled),
                "customized": True,
                "source": row.source,
                "updated_at": row.created_at.isoformat() if row.created_at else None,
                "change_note": row.change_note,
            }

        def base_view(code: str) -> dict[str, Any]:
            meta = baseline.get(code)
            binary = bool(meta.binary) if meta else False
            return {
                "code": code,
                "arch": ARCH_ANY,
                "name": meta.name if meta else code,
                "interpreter": meta.interpreter if meta else infer_interpreter(code, None),
                "content_bytes": meta.content_bytes if meta else 0,
                "content_sha256": meta.sha256 if meta else "",
                "revision": 0,
                "customized": False,
                "source": "baseline",
                "enabled": True,
                "binary": binary,
                "ref_usable": (meta.ref_usable if meta else ("/" not in code and not binary)),
                "in_baseline": meta is not None,
                "updated_at": None,
                "change_note": None,
                "variants": [],
            }

        # 架构排序：any 在最前（它是文本脚本的主形态），其余按固定顺序，
        # 保证下拉与证据里的顺序不随 dict 迭代抖动。
        arch_order = {ARCH_ANY: 0, ARCH_X86: 1, ARCH_ARM: 2}

        for code in baseline:
            rows = by_code.get(code)
            view = base_view(code)
            if not rows:
                items.append(view)
                continue
            variants = sorted((variant_view(code, row) for row in rows), key=lambda v: arch_order.get(v["arch"], 9))
            primary = variants[0]
            view.update({**{k: v for k, v in primary.items() if k not in ("customized",)}})
            view["customized"] = True
            view["variants"] = variants
            # 内置脚本的 ref_usable 由基线决定；平台新增的架构变体不改变它。
            view["ref_usable"] = bool(baseline[code].ref_usable)
            view["in_baseline"] = True
            items.append(view)

        for code, rows in by_code.items():
            if code in baseline:
                continue
            variants = sorted((variant_view(code, row) for row in rows), key=lambda v: arch_order.get(v["arch"], 9))
            primary = variants[0]
            view = {
                "code": code,
                **{k: v for k, v in primary.items() if k != "customized"},
                "customized": True,
                "ref_usable": "/" not in code and not any(v["binary"] for v in variants),
                "in_baseline": False,
                "variants": variants,
            }
            items.append(view)

        items.sort(key=lambda item: (0 if item["ref_usable"] else 1, item["code"]))
        return items

    async def content_of(self, code: str, arch: str | None = None, revision: int | None = None) -> bytes | None:
        """取指定版本原文（bytea 字节）。

        ``arch=None`` 取主变体（any 优先）：管理端不指定架构时看的就是"架构无关的那份"。
        ``revision=0`` 表示平台默认快照，而基线从不保存正文，故返回 None。
        """
        if revision is not None:
            arch_value = normalize_arch(arch)
            result = await self.session.execute(
                select(LogCollectScript.content)
                .where(
                    LogCollectScript.code == code,
                    LogCollectScript.arch == arch_value,
                    LogCollectScript.revision == revision,
                )
                .limit(1)
            )
            content = result.scalar_one_or_none()
            if content is not None:
                return bytes(content or b"")
            # 子目录条目没有数据库行，直接回退基线正文。
            return baseline_content(code) if revision == 0 else None
        # 按 code 精确取最新版本，不再全表扫描拉取所有脚本 bytea。
        target_arches = (normalize_arch(arch),) if arch is not None else ARCHES
        for candidate in target_arches:
            result = await self.session.execute(
                select(LogCollectScript.content)
                .where(
                    LogCollectScript.code == code,
                    LogCollectScript.arch == candidate,
                )
                .order_by(LogCollectScript.revision.desc())
                .limit(1)
            )
            content = result.scalar_one_or_none()
            if content is not None:
                return bytes(content or b"")
        return baseline_content(code)

    async def _script_id(self, code: str) -> uuid.UUID:
        result = await self.session.execute(
            select(LogCollectScript.script_id).where(LogCollectScript.code == code).limit(1)
        )
        script_id = result.scalar_one_or_none()
        if script_id is None:
            raise ScriptError(f"脚本不存在：{code}", "not_found")
        return script_id

    async def list_revisions(self, code: str, arch: str | None = None) -> list[dict[str, Any]]:
        """该 code 的平台版本（基线不算版本，界面上单列为「平台默认」）。

        ``arch=None`` 返回全部架构的版本，每条带 ``arch`` 字段：
        版本历史的语义是"这个脚本被改过什么"，把架构藏起来会让人找不到自己刚传的那份。
        """
        stmt = select(
            LogCollectScript.code,
            LogCollectScript.arch,
            LogCollectScript.revision,
            LogCollectScript.name,
            LogCollectScript.interpreter,
            LogCollectScript.content_sha256,
            func.md5(LogCollectScript.content).label("content_md5"),
            LogCollectScript.content_bytes,
            LogCollectScript.binary,
            LogCollectScript.change_note,
            LogCollectScript.source,
            LogCollectScript.enabled,
            LogCollectScript.created_by,
            LogCollectScript.created_at,
        ).where(LogCollectScript.code == code)
        if arch is not None:
            stmt = stmt.where(LogCollectScript.arch == normalize_arch(arch))
        result = await self.session.execute(
            stmt.order_by(LogCollectScript.arch.asc(), LogCollectScript.revision.desc())
        )
        rows = list(result.all())
        return [
            {
                "code": row.code,
                "arch": row.arch,
                "revision": int(row.revision),
                "name": row.name,
                "interpreter": row.interpreter,
                "content_sha256": row.content_sha256,
                "content_md5": row.content_md5 or "",
                "content_bytes": int(row.content_bytes),
                "binary": bool(row.binary),
                "change_note": row.change_note,
                "source": row.source,
                "enabled": bool(row.enabled),
                "created_by": row.created_by,
                "created_at": row.created_at.isoformat() if row.created_at else None,
            }
            for row in rows
        ]

    async def _load_revision(
        self, script_id: uuid.UUID, arch: str, revision: int
    ) -> LogCollectScript | None:
        """按 (script_id, arch, revision) 精确取一行。

        不用 ``session.get`` 复合主键元组：ORM 主键列顺序是 ``(script_id, revision, arch)``，
        与数据库物理主键 ``(script_id, arch, revision)`` 不一致，按元组传参会把 arch
        绑到 revision 整型列上（asyncpg DataError → 500）。显式 where 条件不依赖顺序。
        """
        result = await self.session.execute(
            select(LogCollectScript).where(
                LogCollectScript.script_id == script_id,
                LogCollectScript.arch == arch,
                LogCollectScript.revision == revision,
            )
        )
        return result.scalars().first()

    async def get_revision(self, code: str, revision: int, arch: str | None = None) -> dict[str, Any] | None:
        script_id = await self._script_id(code)
        if arch is None:
            # 未指定架构时逐个尝试：界面上「查看版本」不带架构，但同一 revision 号
            # 可能同时存在于多个变体，取 any → x86_64 → aarch64 的第一份即可。
            row = None
            for candidate in ARCHES:
                row = await self._load_revision(script_id, candidate, revision)
                if row is not None:
                    break
        else:
            row = await self._load_revision(script_id, normalize_arch(arch), revision)
        if row is None:
            return None
        content = bytes(row.content or b"")
        return {
            "code": row.code,
            "arch": row.arch,
            "revision": int(row.revision),
            "name": row.name,
            "interpreter": row.interpreter,
            "binary": bool(row.binary),
            # 二进制不返回正文（前端文本域无法承载 ELF，且会撑爆响应体）；
            # 前端据 binary=true 显示"二进制，不可在线查看原文"。
            "content": None if row.binary else content.decode("utf-8", errors="replace"),
            "content_sha256": row.content_sha256,
            "content_md5": md5_of(content),
            "content_bytes": int(row.content_bytes),
            "change_note": row.change_note,
            "source": row.source,
            "enabled": bool(row.enabled),
            "created_by": row.created_by,
            "created_at": row.created_at.isoformat() if row.created_at else None,
        }

    # ---------- 写入 ----------

    async def create(
        self,
        *,
        code: str,
        content: str | bytes,
        name: str | None,
        interpreter: str | None,
        change_note: str | None,
        source: str,
        actor: str | None,
        trace_id: str | None,
        arch: str | None = None,
    ) -> dict[str, Any]:
        """新建平台脚本。基线里已有的 code 必须走 ``save``（语义是覆写内置脚本）。

        架构变体（arch=x86_64/aarch64）允许对同一 code 重复新建：
        「同一个脚本名 + 两个架构」本来就是两个变体，不是冲突。
        """
        normal_code = validate_code(code)
        normal_arch = normalize_arch(arch)
        latest = await self._latest_meta_rows(codes=[normal_code])
        if (normal_code, normal_arch) in latest:
            if normal_arch == ARCH_ANY:
                raise ScriptError(f"脚本已存在：{normal_code}", "conflict")
            raise ScriptError(f"脚本的 {normal_arch} 变体已存在，请直接编辑它", "conflict")
        if normal_arch == ARCH_ANY and normal_code in baseline_scripts():
            raise ScriptError("该文件名已存在于平台默认快照，请直接编辑（覆写）它，不要新建", "conflict")
        return await self._insert(
            normal_code,
            arch=normal_arch,
            content=content,
            name=name,
            interpreter=interpreter,
            change_note=change_note or "初始版本",
            source=source,
            actor=actor,
            trace_id=trace_id,
        )

    async def save(
        self,
        *,
        code: str,
        content: str | bytes,
        name: str | None,
        interpreter: str | None,
        change_note: str | None,
        actor: str | None,
        trace_id: str | None,
        arch: str | None = None,
    ) -> dict[str, Any]:
        """保存新版本：基线脚本 = 覆写，平台新增脚本 = 继续迭代，架构变体 = 只影响该架构。"""
        normal_code = validate_code(code)
        normal_arch = normalize_arch(arch)
        meta = baseline_scripts().get(normal_code)
        if not change_note or not change_note.strip():
            raise ScriptError("请填写本次变更说明", "invalid")
        # 防御性边界：save 的语义是迭代已有脚本、覆写基线脚本或为已有脚本新增架构变体；
        # 若 code 既不在基线也没有任何历史行，说明调用方传错了 code（如前端误覆盖文件名），
        # 必须拒绝而不是静默新建一个新脚本。
        existing = await self._latest_meta_rows(codes=[normal_code])
        if meta is None and not existing:
            raise ScriptError(f"脚本不存在：{normal_code}，请使用「新增/导入脚本」创建", "not_found")
        if meta is not None and normal_arch != ARCH_ANY:
            # 内置脚本的架构变体同样是"平台新增的一份二进制"，不是覆写内置文本，
            # 因此来源记 manual/import，避免恢复默认时把二进制也一起清掉而语义含糊。
            logger.info(
                "log_collect.script_variant_save code=%s arch=%s trace_id=%s",
                normal_code,
                normal_arch,
                trace_id,
            )
        return await self._insert(
            normal_code,
            arch=normal_arch,
            content=content,
            name=name,
            interpreter=interpreter,
            change_note=change_note.strip()[:MAX_NOTE_LENGTH],
            source=("baseline" if (meta is not None and normal_arch == ARCH_ANY) else "manual"),
            actor=actor,
            trace_id=trace_id,
        )

    async def _insert(
        self,
        code: str,
        *,
        arch: str,
        content: str | bytes,
        name: str | None,
        interpreter: str | None,
        change_note: str | None,
        source: str,
        actor: str | None,
        trace_id: str | None,
    ) -> dict[str, Any]:
        raw, is_binary = normalize_payload(content)
        if is_binary:
            # 二进制没有 shebang/后缀语义，"解释器"对它不成立：固定记 binary，
            # 免得管理端下拉显示 python 而节点上其实是原生可执行文件。
            normalized_interp = "binary"
        else:
            # 后缀只作为弱证据：真正的执行方式由 shebang 或管理员手选决定。
            # 旧实现把"后缀 != 推断值"当成硬错误，导致无后缀脚本与非 .py/.sh 命名
            # 的内置脚本既导不进来也存不下去。
            normalized_interp, _, _ = resolve_interpreter(code, raw.decode("utf-8"), interpreter)
        latest = await self._latest_meta_rows(codes=[code])
        current = latest.get((code, arch))
        if current is None:
            # script_id 按 code 维度共享：同一脚本的架构变体属于同一个逻辑实体，
            # 版本历史、启停、引用反查都按 code 聚合，各自 revision 独立递增。
            same_code = [row for (row_code, _a), row in latest.items() if row_code == code]
            script_id = same_code[0].script_id if same_code else uuid.uuid4()
            revision = 1
        else:
            script_id = current.script_id
            revision = int(current.revision) + 1
        row = LogCollectScript(
            script_id=script_id,
            revision=revision,
            arch=arch,
            code=code,
            name=(name or code).strip()[:MAX_NAME_LENGTH] or code,
            interpreter=normalized_interp,
            content=raw,
            content_sha256=_sha256(raw),
            content_bytes=len(raw),
            binary=is_binary,
            change_note=change_note,
            source=source,
            enabled=True,
            trace_id=trace_id,
            created_by=(actor or "system")[:255],
        )
        self.session.add(row)
        await self.session.commit()
        return {
            "code": code,
            "arch": arch,
            "revision": revision,
            "content_sha256": row.content_sha256,
            "content_bytes": int(row.content_bytes),
            "interpreter": row.interpreter,
            "binary": bool(row.binary),
            "name": row.name,
            "change_note": row.change_note,
        }

    async def reset(self, code: str, arch: str | None = None) -> bool:
        """恢复默认：删除该 code 的覆写行，退回平台快照。

        ``arch=None`` 删除全部架构变体（含二进制变体）：镜像快照只有一份架构无关
        的文本原件，任何架构变体都是平台加上去的，恢复默认就该一并撤掉。
        """
        meta = baseline_scripts().get(code)
        if meta is None:
            raise ScriptError("只有平台默认快照里的脚本才能恢复默认；新增脚本请直接删除", "invalid")
        stmt = delete(LogCollectScript).where(LogCollectScript.code == code)
        if arch is not None:
            stmt = stmt.where(LogCollectScript.arch == normalize_arch(arch))
        result = await self.session.execute(stmt)
        await self.session.commit()
        return bool(result.rowcount)

    async def delete_script(self, code: str, arch: str | None = None) -> bool:
        """删除平台新增脚本。内置脚本不允许删除（只能恢复默认）。

        ``arch`` 给出时只删除该架构变体（例如换掉一个传错的二进制），
        不给则删除整个 code 的全部变体。
        """
        if code in baseline_scripts():
            raise ScriptError("内置脚本不能删除，请使用「恢复默认」", "invalid")
        stmt = delete(LogCollectScript).where(LogCollectScript.code == code)
        if arch is not None:
            stmt = stmt.where(LogCollectScript.arch == normalize_arch(arch))
        result = await self.session.execute(stmt)
        await self.session.commit()
        return bool(result.rowcount)

    async def set_enabled(self, code: str, enabled: bool, arch: str | None = None) -> bool:
        """启停：``arch`` 为 None 时作用于该 code 的全部架构变体。

        启停必须能按 code 一次覆盖全部变体：管理员停用一个脚本的意思是
        "别再下发它"，不该要求他记得逐架构各点一次。
        """
        latest = await self._latest_meta_rows(codes=[code])
        exists = any(row_code == code for (row_code, _arch) in latest) or code in baseline_scripts()
        if not exists:
            raise ScriptError(f"脚本不存在：{code}", "not_found")
        stmt = update(LogCollectScript).where(LogCollectScript.code == code)
        if arch is not None:
            stmt = stmt.where(LogCollectScript.arch == normalize_arch(arch))
        await self.session.execute(stmt.values(enabled=enabled))
        await self.session.commit()
        return True

    # ---------- 引用与下发 ----------

    async def references(self, code: str) -> list[dict[str, Any]]:
        """反查引用：默认场景（覆写行 + 镜像快照）+ 各自定义场景的最新版本。

        ``asyscol`` 这类配套二进制被 ``asyscol.py`` 包装器引用时，按配套关系
        也算被引用：否则管理员能把正在生效的二进制删掉，下一次任务静默退回旧版。
        """
        refs: list[dict[str, Any]] = []

        # 局部导入避免与默认场景服务形成模块级环（路由同时导入两者）。
        from .log_collect_default_scenario_service import catalog_items
        from .log_collect_spc_catalog import M_WHITELIST

        default_rows = (await self.session.execute(select(LogCollectDefaultScenario))).scalars().all()
        overridden_modules: set[str] = set()
        for row in default_rows:
            overridden_modules.add(row.module_code)
            if _items_reference(row.items, code):
                refs.append({"kind": "default", "target": row.module_code, "revision": int(row.revision)})
        # 未覆写模块走镜像快照：快照同样可能引用脚本（如 asyscol.json → asyscol.py → asyscol）。
        for module in sorted(M_WHITELIST - overridden_modules):
            if _items_reference(catalog_items(module), code):
                refs.append({"kind": "default", "target": module, "revision": 0})

        custom_rows = (await self.session.execute(select(LogCollectCustomScenario))).scalars().all()
        latest_custom: dict[str, LogCollectCustomScenario] = {}
        for row in custom_rows:
            current = latest_custom.get(row.code)
            if current is None or int(row.revision) > int(current.revision):
                latest_custom[row.code] = row
        for row in latest_custom.values():
            if _items_reference(row.items, code):
                refs.append({"kind": "custom", "target": row.code, "revision": int(row.revision)})
        return refs

    async def assert_scenario_items(self, items: Iterable[Any]) -> list[str]:
        """场景保存前校验 action=script 的条目。

        返回"未命中脚本库"的自由输入路径（合法，引用节点自带脚本），
        命中脚本库但已停用的直接报错。

        没有任何 action=script 条目时直接返回、**不查库**：绝大多数场景只配
        路径与专项，为它们多开一次 SELECT 既无意义，也让「保存场景」在库不可用
        时被连坐失败。
        """
        script_items: list[tuple[Any, str]] = []
        for item in items:
            action = getattr(item, "action", None) or (item.get("action") if isinstance(item, dict) else None)
            path = getattr(item, "path", None) or (item.get("path") if isinstance(item, dict) else None)
            if action != "script" or not path:
                continue
            script_items.append((item, str(path)))
        if not script_items:
            return []

        all_codes = [path for _, path in script_items]
        for _, path in script_items:
            all_codes.extend(_script_companion_codes(path))
        latest = await self._latest_meta_rows(codes=all_codes)
        baseline = baseline_scripts()
        free_inputs: list[str] = []
        for item, path in script_items:
            variants = [row for (row_code, _arch), row in latest.items() if row_code == path]
            if variants and not any(row.enabled for row in variants):
                raise ScriptError(f"脚本已停用：{path}，请在收集脚本页启用或改选其它脚本", "conflict")
            # 包装脚本的同目录同名附件（如 asyscol.py 调用同目录 asyscol 二进制）
            # 同样受启停约束：停用后场景能保存但任务建不出来，问题会被推迟到运行期。
            for companion in _script_companion_codes(path):
                companion_variants = [
                    row for (row_code, _arch), row in latest.items() if row_code == companion
                ]
                if companion_variants and not any(row.enabled for row in companion_variants):
                    raise ScriptError(
                        f"脚本已停用：{companion}（{path} 的配套文件），请在收集脚本页启用或移除",
                        "conflict",
                    )
            if not variants and str(path) not in baseline:
                free_inputs.append(str(path))
            # 解释器缺省时回填库/基线值：spc 的 interpreter 空着会让 acli 按后缀猜，
            # dpcollect 这类无扩展名脚本会被猜错，采集直接失败。
            #
            # 二进制变体不回填 interpreter：spc 的 interpreter 只表达"用哪个解释器跑"，
            # 对原生可执行文件不成立；填进去反而让 acli 尝试 `python xxx` 而失败。
            if isinstance(item, dict) and not str(item.get("interpreter") or "").strip():
                interpreter = ""
                any_row = next((row for row in variants if row.arch == ARCH_ANY), None)
                if any_row is not None and not any_row.binary:
                    interpreter = str(any_row.interpreter or "")
                if not interpreter and str(path) in baseline:
                    meta = baseline[str(path)]
                    if not meta.binary:
                        interpreter = meta.interpreter
                if interpreter:
                    item["interpreter"] = interpreter
        return free_inputs

    async def build_script_files(
        self,
        spc_files: list[dict[str, Any]],
        *,
        extra_items: Iterable[Any] | None = None,
    ) -> list[dict[str, Any]]:
        """按本次待执行清单与额外条目生成需要下发的脚本文件。

        ``extra_items`` 用于未覆写的默认场景：它们不下发 spc 文件，但场景条目
        仍然引用了脚本（如 ``asyscol.json`` → ``asyscol.py``），必须与覆写场景
        走同一套脚本解析与下发规则。

        规则（与默认场景同构）：
        - 命中库中最新版本（被覆写的内置脚本 / 平台新增脚本）→ 下发；
        - 未覆写的内置脚本 → **不下发**（节点上本来就是原件，零行为变化）；
        - 未命中库 → 用户自由输入的路径，原样交给 acli，不下发；
        - 命中但已停用 → 抛错，由调用方挡住任务创建；
        - 包装脚本的**配套文件**（同目录同名去扩展名，如 ``asyscol.py`` →
          ``asyscol``）在库中命中时一并下发：节点上 ``asyscol.py`` 只是包装器，
          真正执行采集的是同目录 ``asyscol`` 二进制，只按 spc 的 path 精确匹配
          会让云端更新永远落不到节点。

        架构变体的下发语义（这是本次新增的核心）：
        同一个 code 的所有架构变体都放进 ``variants``，由 bridge 按**每台目标节点**
        的 ``uname -m`` 挑一份写入。为什么不在这里就选好：任务的目标节点可能跨架构
        （混部集群），平台侧没有、也不该有"每台节点是什么架构"的权威事实——
        机器的 ``uname -m`` 才是唯一可信来源，它只存在于节点上。

        ``content`` / ``content_b64`` 由每份变体各自携带：文本走前者，二进制走
        base64（JSON 字符串装不下 ELF 的任意字节）。外层只保留主变体的元信息，
        正文只在 ``variants`` 里出现一次，避免同一批字节重复编码撑大 WS 帧。
        """
        paths: list[str] = []

        def _remember(path: Any) -> None:
            value = str(path or "").strip()
            if value and value not in paths:
                paths.append(value)

        for spc in spc_files or []:
            try:
                parsed = json.loads(str(spc.get("content") or "[]"))
            except (TypeError, ValueError):
                continue
            if not isinstance(parsed, list):
                continue
            for entry in parsed:
                if isinstance(entry, dict) and entry.get("action") == "script":
                    _remember(entry.get("path"))
        for entry in extra_items or []:
            action = getattr(entry, "action", None) or (
                entry.get("action") if isinstance(entry, dict) else None
            )
            if action != "script":
                continue
            path = getattr(entry, "path", None) or (
                entry.get("path") if isinstance(entry, dict) else None
            )
            _remember(path)
        if not paths:
            return []
        # 场景清单只声明包装脚本 path，配套二进制在脚本库里以独立 code 维护；
        # 把同目录同名附件补进下发集合，顺序保持「直接引用脚本在前、配套文件在后」。
        companion_of: dict[str, str] = {}
        for path in list(paths):
            for companion in _script_companion_codes(path):
                if companion in paths or companion in companion_of:
                    continue
                companion_of[companion] = path
                paths.append(companion)
        latest = await self._latest_meta_rows(codes=paths)
        active_by_path: dict[str, list[LogCollectScript]] = {}
        content_keys: list[tuple[str, str, int]] = []
        for path in paths:
            rows = sorted(
                (row for (row_code, _arch), row in latest.items() if row_code == path),
                key=lambda row: {ARCH_ANY: 0, ARCH_X86: 1, ARCH_ARM: 2}.get(row.arch, 9),
            )
            if not rows:
                continue
            disabled = [row for row in rows if not row.enabled]
            if disabled and len(disabled) == len(rows):
                suffix = f"（{companion_of[path]} 的配套文件）" if path in companion_of else ""
                raise ScriptError(f"脚本已停用：{path}{suffix}，无法下发", "conflict")
            # 任一启用的架构变体被停用都要报出来：静默跳过会让「x86 已停用、
            # arm 仍启用」这种半停用状态在混部集群上变成"部分节点跑旧内容"。
            for row in disabled:
                logger.warning(
                    "log_collect.script_variant_disabled code=%s arch=%s",
                    path,
                    row.arch,
                )
            active = [row for row in rows if row.enabled]
            active_by_path[path] = active
            for row in active:
                content_keys.append((row.code, row.arch, int(row.revision)))

        contents = await self._load_contents(content_keys)
        files: list[dict[str, Any]] = []
        for path in paths:
            active = active_by_path.get(path)
            if not active:
                continue
            primary = active[0]
            entry: dict[str, Any] = {
                "code": primary.code,
                "name": primary.name,
                "sha256": primary.content_sha256,
                "bytes": int(primary.content_bytes),
                "revision": int(primary.revision),
                "interpreter": primary.interpreter,
                "arch": primary.arch,
                "binary": bool(primary.binary),
            }
            variants = [
                _variant_payload(row, contents.get((row.code, row.arch, int(row.revision)), b""))
                for row in active
            ]
            if primary.binary:
                # 外层不再重复带 content_b64：每份变体已各带一份，外层那份是
                # 同一批字节的第二次编码。双架构 8MiB 时省下 ~10.7MiB，把 WS
                # 帧从 ~32MiB（超过 x/net 默认 32MiB 帧上限）压回 ~21.4MiB。
                # 兼容旧协议：旧桥不认 variants 也不认 content_b64，本就收不了
                # 二进制；新桥在 variants 非空时只读 variants。故此处留空安全。
                entry["content"] = ""
            else:
                primary_bytes = contents.get((primary.code, primary.arch, int(primary.revision)), b"")
                entry["content"] = primary_bytes.decode("utf-8")
            entry["variants"] = variants
            files.append(entry)
        return files


def _b64(data: bytes) -> str:
    """二进制正文的唯一编码入口（base64 标准字母表，带填充）。"""
    return base64.b64encode(data).decode("ascii")


def _variant_payload(row: LogCollectScript, content: bytes | None = None) -> dict[str, Any]:
    """一份架构变体的下发载荷。

    ``content`` 与 ``content_b64`` 二选一：文本走前者（可直接进 WS JSON 且可读），
    二进制只能走后者。两者都由服务端算好，bridge 不再做编码判断。
    """
    binary = bool(row.binary)
    raw = bytes(row.content or b"") if content is None else content
    payload: dict[str, Any] = {
        "arch": row.arch,
        "sha256": row.content_sha256,
        "bytes": int(row.content_bytes),
        "revision": int(row.revision),
        "interpreter": row.interpreter,
        "binary": binary,
    }
    if binary:
        payload["content_b64"] = _b64(raw)
    else:
        payload["content"] = raw.decode("utf-8")
    return payload


def _script_companion_codes(path: str) -> list[str]:
    """包装脚本配套文件的推导：同目录、去掉最后一个扩展名后的同名文件。

    节点上的 ``asyscol.py`` 只是包装器，它调用同目录的 ``asyscol`` 二进制完成采集；
    场景清单只写 ``action=script path=asyscol.py``，不会声明配套二进制。
    配套文件的 code 与包装脚本 stem 相同（``asyscol.py`` → ``asyscol``），
    平台按这个规则把它纳入引用反查与下发集合，避免云端更新被静默忽略。
    无扩展名的脚本（如 ``dpcollect``）不会推出配套 code。
    """
    directory, _, filename = path.rpartition("/")
    if "." not in filename:
        return []
    stem = filename.rsplit(".", 1)[0]
    if not stem or stem.startswith("."):
        return []
    return [f"{directory}/{stem}" if directory else stem]


def _items_reference(items: Any, code: str) -> bool:
    if not isinstance(items, list):
        return False
    for item in items:
        if not isinstance(item, dict) or item.get("action") != "script":
            continue
        path = str(item.get("path") or "")
        if path == code or code in _script_companion_codes(path):
            return True
    return False
