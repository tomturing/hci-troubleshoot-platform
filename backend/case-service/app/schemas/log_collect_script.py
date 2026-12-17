"""日志收集「收集脚本」库的请求/响应模型。

边界与默认场景一致：内容校验的唯一真源在 service 层（同时被保存、导入、
场景引用校验、任务下发四处复用），模型层只做长度与类型约束，避免多份规则漂移。

架构维度（``arch``）：同一个 code 可以同时持有 x86_64 与 aarch64 两份二进制。
``any`` 是缺省值，表示与架构无关（全部文本脚本）。二进制变体不走本文件的
JSON body 通道，而是走 ``POST /binary`` 的原始字节上传——JSON 字符串装不下 ELF。
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ScriptSource = Literal["manual", "import", "baseline"]
ScriptArch = Literal["any", "x86_64", "aarch64"]


class LogCollectScriptSaveRequest(BaseModel):
    """保存新版本（覆写内置脚本 / 平台新增脚本继续迭代）。"""

    content: str = Field(min_length=1)
    name: str | None = Field(default=None, max_length=64)
    interpreter: str | None = Field(default=None, max_length=16)
    change_note: str | None = Field(default=None, max_length=200)
    # any = 架构无关文本；x86_64/aarch64 = 架构专属变体。
    arch: ScriptArch | None = None


class LogCollectScriptCreateRequest(LogCollectScriptSaveRequest):
    """新建平台脚本；``code`` 是落盘文件名，创建后不可改。"""

    code: str = Field(min_length=1, max_length=64)
    source: Literal["manual", "import"] = "manual"


class LogCollectScriptValidateRequest(BaseModel):
    """保存前试算：返回归一化后的真实下发内容摘要。"""

    code: str = Field(min_length=1, max_length=64)
    content: str = Field(min_length=1)
    interpreter: str | None = Field(default=None, max_length=16)
    arch: ScriptArch | None = None


class LogCollectScriptVariant(BaseModel):
    """同一 code 下某个架构变体的元数据（不含正文）。"""

    arch: str
    revision: int = 0
    name: str = ""
    interpreter: str = ""
    content_bytes: int = 0
    content_sha256: str = ""
    binary: bool = False
    enabled: bool = True
    customized: bool = False
    source: str = "baseline"
    updated_at: str | None = None
    change_note: str | None = None


class LogCollectScriptSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    code: str
    name: str
    interpreter: str
    content_bytes: int
    content_sha256: str
    revision: int = 0
    customized: bool = False
    source: str = "baseline"
    enabled: bool = True
    binary: bool = False
    ref_usable: bool = True
    in_baseline: bool = True
    updated_at: str | None = None
    change_note: str | None = None
    # 主变体的架构（any 优先）与该 code 下全部架构变体：
    # 界面按 code 一行展示，展开后才是"x86_64 / aarch64 分别配了没有"。
    arch: str = "any"
    variants: list[LogCollectScriptVariant] = Field(default_factory=list)


class LogCollectScriptListResponse(BaseModel):
    scripts: list[LogCollectScriptSummary]
    total: int = 0
    baseline_total: int = 0
    # demo（仓库示例）/ env（环境注入）/ missing：UI 要能让管理员知道
    # 当前列表的"内置脚本"是不是真实设备清单，避免把示例当成节点事实。
    baseline_source: str = "demo"


class LogCollectScriptDetail(LogCollectScriptSummary):
    content: str | None = None


class LogCollectScriptRevision(BaseModel):
    code: str
    revision: int
    name: str
    interpreter: str
    content_sha256: str
    content_md5: str = ""
    content_bytes: int
    change_note: str | None = None
    source: str = "manual"
    enabled: bool = True
    arch: str = "any"
    binary: bool = False
    created_by: str | None = None
    created_at: str | None = None


class LogCollectScriptRevisionDetail(LogCollectScriptRevision):
    # 二进制版本不返回正文（文本域承载不了 ELF），由 binary=true 提示。
    content: str | None = None


class LogCollectScriptRevisionListResponse(BaseModel):
    revisions: list[LogCollectScriptRevision]


class LogCollectScriptValidationResponse(BaseModel):
    ok: bool
    code: str = ""
    interpreter: str = ""
    # 判定依据：shebang / suffix / default / manual / binary。界面据此解释
    # "为什么是 python"，避免管理员在无后缀脚本上反复改解释器却不知道谁在生效。
    interpreter_source: str = ""
    content_sha256: str = ""
    content_bytes: int = 0
    arch: str = "any"
    binary: bool = False
    issues: list[str] = Field(default_factory=list)
    # 不阻断保存的提示：后缀与 shebang 冲突、无 shebang 默认 bash 等。
    warnings: list[str] = Field(default_factory=list)


class LogCollectScriptReference(BaseModel):
    kind: Literal["default", "custom"]
    target: str
    revision: int


class LogCollectScriptReferenceListResponse(BaseModel):
    references: list[LogCollectScriptReference]
