"""日志收集任务的请求/响应模型。

校验口径与 terminal_bridge 保持一致（bridge 会二次校验）：插件本身不防注入，
平台层先拦住非法工单号、专项、日期跨度、路径与上传地址。
"""

from __future__ import annotations

import ipaddress
from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .log_collect_display import (
    LogCollectArtifactInfo,
    LogCollectDisplay,
    LogCollectNetworkInfo,
    LogCollectTransferInfo,
)

LogCollectStatus = Literal[
    "pending",
    "probing",
    "installing",
    "collecting",
    "packaging",
    "uploading",
    "completed",
    "failed",
    "cancelled",
]
LogCollectModule = Literal[
    "other",
    "system",
    "slowdisk",
    "network",
    "storage",
    "vm_start",
    "vm_suspend",
    "host_offline",
    "performance",
    "core",
    "asyscol",
]
# 交付路径收敛为两条：acli_direct = P1（HCI 直传 5888），bridge_relay = P2（bridge 中转）。
# 原 platform_direct（平台直传）对应已废弃的 P2，不再接受。
UploadMode = Literal["acli_direct", "bridge_relay", "none"]
# 创建任务时可选定的交付路径：只允许两条真实链路。
# ``none`` 是历史空值语义（老记录没有 upload_mode），不允许作为用户的"设置"。
PlannedUploadMode = Literal["acli_direct", "bridge_relay"]

# 交付状态：描述「产物是否真的从节点到达平台」。
#
# 与 ``LogCollectStatus`` 正交，故意不复用：
#   - status=completed 只说明 acli 报采集完成，不代表平台收到了任何字节
#     （2026-10-27 任务 630a39bb 即 completed + 零产物 + 无 delivery.submit）；
#   - 补交付可以在任务已 completed/failed 之后重复执行，只推进 delivery_status。
DeliveryStatus = Literal[
    "none",  # 从未发起交付
    "queued",  # 已签发上传会话，等 bridge 执行
    "pulling",  # bridge 正从节点拉包
    "uploading",  # 正在分片上传到平台
    "relaying",  # 平台已合并，正在代传到日志服务器
    "delivered",  # 终态：已归档
    "failed",  # 终态：失败（可再次发起）
]

# 活跃状态：同一工单只允许一个（与部分唯一索引一致）
ACTIVE_STATUSES: frozenset[str] = frozenset(
    {"pending", "probing", "installing", "collecting", "packaging", "uploading"}
)
TERMINAL_STATUSES: frozenset[str] = frozenset({"completed", "failed", "cancelled"})

MAX_DATE_RANGE_DAYS = 30


class LogCollectTaskCreate(BaseModel):
    """创建任务请求。"""

    case_id: str = Field(
        pattern=r"^Q[0-9]{8}[0-9]{5}$",
        description="关联工单号（Q + 8 位日期 + 5 位序号），同时作为 acli -s",
    )
    origin_node_ip: str = Field(min_length=1, max_length=64, description="发起采集的 HCI 节点")
    modules: list[LogCollectModule] = Field(min_length=1, description="收集专项")
    date_from: date
    date_to: date
    ips: list[str] = Field(default_factory=lambda: ["all"], description='目标主机；["all"] 表示全部在线节点')
    extra_paths: list[str] = Field(default_factory=list, max_length=20)
    custom_scenario_id: UUID | None = Field(
        default=None,
        description=(
            "选用的自定义场景（acli -c）。服务端按该 ID 取最新 revision、展开 {date}、"
            "合并 extra_paths 后生成配置；客户端不得自行拼 config。"
        ),
    )
    remote_url: str | None = Field(default=None, description="上传目标（仅 http/https 官方日志服务器）")
    upload_mode: PlannedUploadMode | None = Field(
        default=None,
        description=(
            "交付路径（创建时确定）：acli_direct=P1 直传日志服务器；bridge_relay=P2 经平台中转。"
            "省略时按 remote_url 是否提供推断，兼容未升级的客户端。"
        ),
    )
    baseline_report_hash: str | None = Field(
        default=None,
        max_length=64,
        description=(
            "下发前锚定的节点报告指纹（`acli log_collect progress` 原文的 "
            "`长度-FNV32`）。同一工单重复 create 时插件会先返回上一次任务的报告，"
            "有该指纹才能判断报告是否已刷新成本次任务。"
        ),
    )
    trace_id: str | None = Field(default=None, max_length=64)
    # 探测事实（前端 probe 结果）：失败任务必须能自证运行环境，
    # 否则无法区分「acli 版本不支持 log_collect」与「参数/环境错误」。
    arch: str | None = Field(default=None, max_length=16, description="发起节点架构（probe 实测）")
    acli_version: str | None = Field(default=None, max_length=32, description="发起节点 acli 版本（probe 实测）")
    hci_version: str | None = Field(
        default=None,
        max_length=32,
        description=(
            "目标集群 HCI 产品版本（probe 从节点版本文件实测，不依赖 acli）。"
            "日志收集工单不走 SSH 建单流程，缺了它管理端「版本架构」只剩架构。"
        ),
    )
    probe: dict[str, Any] | None = Field(
        default=None,
        description=(
            "下发前的探测快照（acli 版本/构建/架构/节点清单数/场景目录来源/"
            "日志服务器可达性与两项失败原因）。"
            '任务失败后必须能回答"当时那台机器是什么状态"，只留在前端内存里，'
            "关面板或换端就永久丢失（2026-10-28 现场：任务 detail 只有报告指纹）。"
        ),
    )

    @field_validator("origin_node_ip")
    @classmethod
    def _validate_origin_ip(cls, value: str) -> str:
        try:
            ipaddress.ip_address(value)
        except ValueError as exc:
            raise ValueError(f"非法节点 IP：{value}") from exc
        return value

    @field_validator("modules")
    @classmethod
    def _dedupe_modules(cls, value: list[str]) -> list[str]:
        # 保序去重：acli -m 会按顺序拼接，重复项没有意义。
        return list(dict.fromkeys(value))

    @field_validator("ips")
    @classmethod
    def _validate_ips(cls, value: list[str]) -> list[str]:
        if not value:
            return ["all"]
        # 空白项不构成"选择了一台主机"，不能因为它放行/放大计数
        effective = [item for item in value if item and item.strip()]
        if not effective:
            return ["all"]
        normalized: list[str] = []
        for item in effective:
            item = item.strip()
            if item == "all":
                # 第一性原理：`all` 与具体 IP 混写没有语义（"全部"已包含"其中某一台"），
                # 只能是二选一。早先在这里静默收窄为 ["all"]，会让落库结果与 bridge
                # 实际收到的字符串不一致：bridge 按原串校验判非法，平台却已建出任务，
                # 用户最终看到的是"任务已创建但下发失败"。
                if len(effective) > 1:
                    raise ValueError("目标主机 all 不能与具体 IP 混写")
                return ["all"]
            try:
                ipaddress.IPv4Address(item)
            except ValueError as exc:
                raise ValueError(f"非法主机 IP：{item}") from exc
            normalized.append(item)
        return normalized

    @field_validator("extra_paths")
    @classmethod
    def _validate_extra_paths(cls, value: list[str]) -> list[str]:
        for item in value:
            if not item.startswith("/") or ".." in item:
                raise ValueError(f"额外收集路径必须是绝对路径且不允许 ..：{item}")
            if any(ch in item for ch in " \t\r\n'\"`;|&$"):
                raise ValueError(f"额外收集路径包含非法字符：{item}")
        return value

    @field_validator("remote_url")
    @classmethod
    def _validate_remote_url(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        if not value.startswith(("http://", "https://")):
            raise ValueError("上传地址必须以 http:// 或 https:// 开头")
        if any(ch in value for ch in " \t\r\n'\"`;|&$"):
            raise ValueError("上传地址包含非法字符")
        return value

    @model_validator(mode="after")
    def _validate_date_range(self) -> LogCollectTaskCreate:
        if self.date_to < self.date_from:
            raise ValueError("结束日期不能早于开始日期")
        if (self.date_to - self.date_from).days + 1 > MAX_DATE_RANGE_DAYS:
            raise ValueError(f"收集范围不能超过 {MAX_DATE_RANGE_DAYS} 天")
        return self

    @model_validator(mode="after")
    def _validate_upload_mode(self) -> LogCollectTaskCreate:
        """交付路径与上传地址必须一致。

        二者是同一决策的两个投影：P1 的唯一实现方式是让 acli 带 ``-u`` 直传，
        因此有路径无地址无法执行；反过来给了地址却声明 P2，会让"平台留副本"
        这个承诺失效（acli 会自己传给 5888，平台拿不到包）。
        发现矛盾时拒绝，而不是静默取一个——静默取舍正是路径不可追溯的成因。
        """
        if self.upload_mode == "acli_direct" and not self.remote_url:
            raise ValueError("P1 直传必须提供日志服务器上传地址（remote_url）")
        if self.upload_mode == "bridge_relay" and self.remote_url:
            raise ValueError("P2 经平台中转不应提供 remote_url：该值只用于 acli 直传")
        return self

    @field_validator("case_id")
    @classmethod
    def _validate_case_id_date(cls, value: str) -> str:
        """日期段必须真实存在（20261032 这类"格式合法但日期非法"的号要拒绝）。"""
        try:
            datetime.strptime(value[1:9], "%Y%m%d")
        except ValueError as exc:
            raise ValueError("工单号中的日期不合法，应为 Q + YYYYMMDD + 5 位序号") from exc
        return value


class NodeObservedFacts(BaseModel):
    """节点侧观测事实（``node_observed``）。

    第一性原理：浏览器/桥接端只能观测事实，不能给「结论」。把 facts 与
    conclusion 拆开后，``status/completed`` 不再等于「已拿到可用日志」，
    结论由平台按证据推导（见 ``app/domain/log_collect_display.py``）。

    允许字段严格白名单：产物是否可信、交付是否成立这类判断字段
    （``detail.artifact_quality`` / ``delivery_*`` / ``relay_*``）不在其中，
    客户端写不进来。
    """

    status: LogCollectStatus | None = None
    progress: int | None = Field(default=None, ge=0, le=100)
    arch: str | None = Field(default=None, max_length=16)
    acli_version: str | None = Field(default=None, max_length=32)
    archive_path: str | None = None
    archive_size: int | None = Field(default=None, ge=0)
    archive_sha256: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    error_code: str | None = Field(default=None, max_length=64)
    error_message: str | None = None
    detail: dict | None = None
    # 自定义场景/spc 回执：由 bridge 据节点实际写入结果补报。
    config_path: str | None = Field(default=None, max_length=512)
    preflight_missing: list[str] | None = None
    spc_slot: str | None = Field(default=None, max_length=32)
    spc_sha256: str | None = Field(default=None, max_length=64)
    spc_hosts: list[dict] | None = Field(default=None, max_length=512)
    spc_slots: list[str] | None = Field(default=None, max_length=16)
    restore_status: Literal["none", "pending", "success", "failed"] | None = None
    # 收集脚本（覆写 script/ 目录）：与 spc 并列的另一条文件通道，证据必须独立记录。
    script_codes: list[str] | None = Field(default=None, max_length=32)
    script_sha256: dict[str, str] | None = None
    script_hosts: list[dict] | None = Field(default=None, max_length=512)
    script_restore_status: Literal["none", "pending", "success", "failed"] | None = None


class LogCollectTaskPatch(BaseModel):
    """更新任务状态与制品元数据。

    进度语义（重要）：
    - ``acli log_collect progress`` 的权威源在 HCI 的 ``cluster_progress.json``，
      只要知道 ``origin_node_ip`` 就能随时重建，因此 **平台不保存实时进度**；
    - ``progress`` / ``detail`` 只是**快照**，用于任务列表兜底展示，允许为空；
    - 推荐只在**状态跃迁与终态**时调用本接口（每任务 ≤6 次），避免每 5 秒轮询写库
      造成写放大，以及"平台进度与 HCI 不一致"的双源冲突。
    """

    status: LogCollectStatus | None = None
    progress: int | None = Field(default=None, ge=0, le=100, description="进度快照，非权威值")
    arch: str | None = Field(default=None, max_length=16)
    acli_version: str | None = Field(default=None, max_length=32)
    upload_mode: UploadMode | None = None
    archive_path: str | None = None
    archive_size: int | None = Field(default=None, ge=0)
    archive_sha256: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    # 交付状态是单一权威字段：公共 PATCH 里的 delivery_status 会被服务端**静默忽略**
    # （single-writer，2026-11-06 Q2026110601054）。要写它只能走服务端入口：
    # verify-archive（强证据，平台回查归档件）或 p1-delivered（弱证据，节点自报）。
    # 与 status 正交，因此不参与状态机校验。
    delivery_status: DeliveryStatus | None = None
    delivery_error: str | None = None
    # 交付结束时刻由服务端在核验通过/失败时写入，不交给客户端自报——
    # P1 归档核验是一次服务端确认，时间戳必须与结论同源。
    delivery_finished_at: datetime | None = None
    detail: dict | None = None
    error_code: str | None = Field(default=None, max_length=64)
    error_message: str | None = None
    # 自定义场景（acli -c）：由前端在 create 成功后据 bridge 回执补写，
    # 用于回答"配置写到哪、哪些路径在发起节点上没找到"。
    config_path: str | None = Field(default=None, max_length=512)
    preflight_missing: list[str] | None = None
    # spc 场景（覆写 core.json）：由前端据 bridge 回执补写。
    # spc_hosts 有上限：节点数是有限集合，不设界就等于允许客户端把任意体积
    # JSON 塞进任务行（写放大且拖慢列表查询）。
    spc_slot: str | None = Field(default=None, max_length=32)
    spc_sha256: str | None = Field(default=None, max_length=64)
    spc_hosts: list[dict] | None = Field(default=None, max_length=512)
    # 多槽位：平台兜底 restore_spc 依据它逐槽位还原；槽位名必须是 acli 模块短名。
    spc_slots: list[str] | None = Field(default=None, max_length=16)
    # 取值域定死：还原态是判定依据，不是自由文本。客户端写入它虽无法被平台验证
    # （桥在客户侧），但至少不能出现第二个"看似成功"的拼写。
    restore_status: Literal["none", "pending", "success", "failed"] | None = None
    # 脚本回执：由 bridge 据节点实际写入/还原结果补报。
    # 与 restore_status 分开：脚本与清单是两条独立还原通道，混成一个状态会让
    # "清单已还原、脚本还残留"这种情况无法表达。
    script_codes: list[str] | None = Field(default=None, max_length=32)
    script_sha256: dict[str, str] | None = None
    script_hosts: list[dict] | None = Field(default=None, max_length=512)
    script_restore_status: Literal["none", "pending", "success", "failed"] | None = None
    # 推荐入口：节点事实。字段与上面并列字段同义（客户端可任选其一），
    # 但只有走这里才会被贴上「fact」审计，语义上不再冒充结论。
    node_observed: NodeObservedFacts | None = None

    @model_validator(mode="after")
    def _require_any_field(self) -> LogCollectTaskPatch:
        if not self.model_dump(exclude_none=True):
            raise ValueError("至少要提供一个待更新字段")
        return self


class LogCollectTaskResponse(BaseModel):
    """任务响应。"""

    model_config = ConfigDict(from_attributes=True)

    task_id: UUID
    case_id: str
    origin_node_ip: str
    modules: list[str]

    @field_validator("origin_node_ip", mode="before")
    @classmethod
    def _coerce_inet(cls, value):
        """INET 列经 asyncpg 返回 IPv4Address/IPv6Address，响应契约是字符串。

        不转会导致 `ResponseValidationError`（500）：Pydantic 严格模式下
        `IPv4Address` 不是 str。这里统一在序列化前转字符串。
        """
        return str(value) if value is not None else value

    date_from: date
    date_to: date
    ips: list[str]
    extra_paths: list[str] | None = None
    remote_url: str | None = None
    status: str
    progress: int
    arch: str | None = None
    acli_version: str | None = None
    upload_mode: str | None = None
    archive_path: str | None = None
    # 节点侧清理路径：P2 的 archive_path 是平台对象 key，绝不能用于 rm -f。
    # 仅当 bridge_execution_logs 里存在该工单的节点侧 progress 证据时，
    # 才由路由层附加；缺失时前端必须改为「不提供清理命令」，不得自行拼路径。
    node_archive_path: str | None = Field(
        default=None,
        description="节点上采集包的绝对路径（有节点侧证据才返回；绝不是平台对象 key）",
    )
    archive_size: int | None = None
    archive_sha256: str | None = None
    # 清理提示：平台不自动删除、不提供删除 API，仅以这些字段驱动告警展示
    cleanup_state: str = "none"
    cleanup_reason: str | None = None
    archive_deleted: bool = False
    # P2 段③ 代传状态（与主状态机解耦）
    relay_status: str = "none"
    relay_chunk_index: int | None = None
    relay_chunk_total: int | None = None
    relay_restarts: int = 0
    # 完整性结论：verified / unverified（见 log_collect_task.integrity_state）
    integrity_state: str = "unverified"
    # 交付状态（与采集状态正交）：补交付可重复执行，只改这些字段、不动 status
    delivery_status: str = "none"
    delivery_started_at: datetime | None = None
    delivery_finished_at: datetime | None = None
    delivery_attempts: int = 0
    delivery_error: str | None = None
    detail: dict = Field(default_factory=dict)
    task_source: str = "platform"
    current_stage: str | None = None
    archive_bind_key: str | None = None
    error_code: str | None = None
    error_message: str | None = None
    created_by: str
    trace_id: str | None = None
    created_at: datetime
    updated_at: datetime
    finished_at: datetime | None = None
    # ── P1 直传票据（2026-11-03）──────────────────────────────────────────
    # 只在「创建时选了 P1 且平台已配置票据密钥」时下发。前端必须把它透传给
    # bridge，由 bridge 拼进 acli 的 `-L 0:Authorization:Bearer <ticket>`。
    # 票据是 per-task 短期凭据：不进 URL、不落库、不写日志。
    p1_ticket: str | None = Field(
        default=None,
        description="P1 直传票据（仅创建响应下发；缺失表示应走 P2 或需重新创建任务）",
    )
    p1_ticket_expires_at: int | None = Field(
        default=None,
        description="票据过期时间（Unix 秒）；前端据此判断是否需要提示重新建任务",
    )
    # ── 自定义场景（acli -c）──────────────────────────────────────────────
    # config_json 只在**创建响应**里出现：bridge 写文件需要原文，但平台不留副本。
    # 它是平台生成的结构化结果，前端只负责透传，不得展示为可编辑项。
    custom_scenario_id: UUID | None = None
    custom_scenario_revision: int | None = None
    # 「用户选了哪个场景」的语义字段：与 modules 分离。
    # 自定义场景（spc）下发时必须 `-m core`，modules 会被覆写成 ["core"]，
    # 直接拿 modules 展示会把实现细节当用户选择（Q2026110302166）。
    scenario_kind: Literal["default", "custom"] | None = Field(
        default=None, description="场景类型：默认场景 / 自定义场景"
    )
    scenario_label: str | None = Field(
        default=None, description="场景名称快照（创建时固化，场景改名或删除后仍可解释历史）"
    )
    scenario_slot: str | None = Field(
        default=None, description="自定义场景占用的 acli 槽位（spc 固定为 core，仅技术说明）"
    )
    config_json: str | None = Field(default=None, description="仅创建响应：透传给 bridge 写入节点")
    spc_json: str | None = Field(default=None, description="仅创建响应：spc 收集定义原文")
    spc_sha256: str | None = None
    spc_slot: str | None = None
    # 默认场景多槽位：每份清单对应一个 acli 模块，前端原样透传给 bridge。
    # 只在创建响应里出现（平台不留副本），与单槽位 spc_json 互斥。
    spc_files: list[dict] | None = Field(default=None, description="仅创建响应：逐槽位清单原文与摘要")
    # 收集脚本：与 spc_files 同一条链路（服务端只序列化、bridge 负责写节点）。
    # 只在创建响应出现，平台不留节点副本；客户前端不解析、不展示。
    script_files: list[dict] | None = Field(
        default=None, description="仅创建响应：需要覆写到节点的脚本原文（code/content/sha256/revision）"
    )
    spc_slots: list[str] | None = Field(default=None, description="仅创建响应：本次覆写的槽位集合，供兜底还原")
    # 逐台写入证据与还原态：回答"改了哪几台、备份叫什么、现在还原了没有"。
    # 还原态不是采集状态的一部分（采集可能早已 completed），必须独立可查。
    spc_hosts: list[dict] | None = None
    restore_status: Literal["none", "pending", "success", "failed"] | None = None
    # 收集脚本覆写与还原证据：与 spc_hosts/restore_status 并列的另一条通道。
    # 缺失这些响应字段会导致前端拿不到 script_codes，结果页「收集脚本」行直接不渲染
    # （2026-12-17 Q2026110302166，任务 97fc5701 页面上看不到未确认还原与重试入口）。
    script_codes: list[str] | None = None
    script_sha256: dict[str, str] | None = None
    script_hosts: list[dict] | None = None
    script_restore_status: Literal["none", "pending", "success", "failed"] | None = None
    config_sha256: str | None = None
    path_count: int | None = None
    preflight_missing: list[str] | None = None
    # ── 派生展示字段（只读，平台按证据推导，不接受客户端写入）──────────────
    # 存在的意义：让「有没有拿到可用日志」这件事只有一个答案来源，
    # 界面不再各自用 status/progress/包大小拼结论（Q2026111201130）。
    display: LogCollectDisplay | None = Field(default=None, description="三维状态：phase / conclusion / conditions")
    artifact: LogCollectArtifactInfo | None = Field(
        default=None, description="产物证据：质量、原因、条目数、统一体积口径"
    )
    transfer: LogCollectTransferInfo | None = Field(
        default=None, description="传输速率/ETA/停滞；旧桥接端不上报时为 null"
    )
    network: LogCollectNetworkInfo | None = Field(default=None, description="下发前网络探测结论；未探测时为 null")
    # 只在 create 响应里出现：bridge 用票据上报证据（绑定 task_id，24h）。
    # 其余读接口一律返回 null，避免票据随轮询响应到处扩散。
    evidence_ticket: str | None = Field(default=None, description="证据上报短期票据（仅创建响应）")


class LogCollectTaskListResponse(BaseModel):
    total: int
    items: list[LogCollectTaskResponse]


class P1ArchiveVerifyRequest(BaseModel):
    """P1 归档核验请求。"""

    archive_size: int | None = Field(
        default=None,
        ge=0,
        description=(
            "节点侧报告的压缩包字节数（acli progress 的 archive_size）。"
            "给出时与 5888 归档件大小比对；缺失则只做存在性与时间窗校验。"
        ),
    )
    archive_size_basis: Literal["observed", "confirmed"] | None = Field(
        default=None,
        description=(
            "期望值的观测来源：confirmed=采集/上传完成时确认的体积（可用于截断判定）；"
            "observed 或缺省=采集过程中的观测。同工单换模块重收时固定路径会残留"
            "上一批次的包，其体积会被误当成本次期望值（Q2026112700769），"
            "因此不可信来源只做待核对，不判 size_mismatch。"
        ),
    )
    upload_state: str | None = Field(
        default=None,
        max_length=200,
        description=(
            "节点 acli progress 里 upload_state 的原文（中英文均可），随核验一起上报。"
            "服务端先做失败语义分类再落 detail.p1_upload_check，"
            "使「节点已明确上传失败且无归档件」直接归因为节点直传失败，不再等 10 分钟窗口。"
        ),
    )
    upload_error: str | None = Field(
        default=None,
        max_length=500,
        description="节点自报的上传失败原因（脱敏截断后落 detail.p1_upload_check.upload_error）",
    )


class P1DeliveryAttestRequest(BaseModel):
    """P1 交付自报请求：转述节点 acli 报告的「发送成功」。

    这是**弱证据**通道，存在的前提是两条硬事实：
    1. P1 的交付对平台不可观测，acli 报成功后插件会立刻自删压缩包
       （Q2026102701193：界面若判"未交付"，用户点重传必然 stat exit 1，彻底死锁）；
    2. 浏览器可伪造的公共 PATCH 绝不能写交付终态（否则任何前端 bug 都能伪造"已交付"）。

    因此这里既不放开 PATCH，也不允许浏览器直接落终态：请求只携带 acli 的原始
    ``upload_state``，由**服务端**判定是否含成功语义，再走 server_authoritative
    入口写 delivered，并强制标注 ``delivery_evidence=acli_self_reported``。
    """

    upload_state: str | None = Field(
        default=None,
        max_length=200,
        description=(
            "acli progress 里 upload_state 的原文（中英文均可）。"
            "服务端自行判定成功语义：判不出成功即拒绝，绝不默认成功。"
        ),
    )
    archive_size: int | None = Field(
        default=None,
        ge=0,
        description="节点侧报告的压缩包字节数；仅在任务记录缺失时用于补齐，不覆盖已知值",
    )


class P1ArchiveVerifyResponse(BaseModel):
    """P1 归档核验结论。

    为什么必须由服务端给结论：P1 链路上平台没有源包副本，acli 报"上传成功"
    是唯一证据；没有这一步，"delivered" 等于采信客户端自述。
    """

    task_id: UUID
    verified: bool
    reason: str
    filename: str
    expected_size: int | None = None
    archived_size: int | None = None
    archived_at: datetime | None = None
    target_path: str | None = None
    detail: dict = Field(default_factory=dict)


# ── P2 段②：客户 PC → 平台 分块上传 ──────────────────────────────────────────
# 会话标识即 task_id（1 任务 : 1 包 : 1 会话），因此请求/响应均不含独立 upload_id 之外的字段。


class UploadInitRequest(BaseModel):
    """初始化上传会话。``expected_sha256`` 可由客户端在拉取完成后计算并声明。"""

    total_size: int = Field(gt=0, description="压缩包总字节数")
    expected_sha256: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    # 内容指纹：把"同名文件被重新采集覆盖"也识别成新内容，而不只看字节数。
    # 老前端不传时回落为只比 total_size，保证现场未升级的页面不受影响。
    archive_fingerprint: str | None = Field(
        default=None,
        max_length=256,
        description="源包内容指纹（如 size:generation 或 sha256）；用于识别同名换包",
    )


class UploadInitResponse(BaseModel):
    upload_id: str
    upload_token: str = Field(description="数据面直连用的短期 token，绑定 task_id")
    chunk_size: int
    part_count: int
    total_size: int
    uploaded_parts: list[int]
    missing_parts: list[int]
    # 会话代际：与任务当前代际不一致时，旧会话的迟到分片一律拒绝。
    delivery_epoch: int = 0


class DeliverRequest(BaseModel):
    """补交付请求：把节点上**已有的**包重新交付一次。

    只需要两个物理事实：包多大、包在哪。二者都由前端从 bridge 的 stat 结果直接取得，
    平台不再向节点要任何数据——平台本来就够不着客户内网的 HCI。
    """

    total_size: int = Field(ge=1, description="节点上压缩包的字节数（bridge stat 结果）")
    expected_sha256: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    source_path: str | None = Field(
        default=None,
        max_length=512,
        description="节点上压缩包路径，仅登记给 bridge 使用；平台不访问该路径",
    )
    force: bool = Field(default=False, description="已交付是否强制重传")
    archive_fingerprint: str | None = Field(
        default=None,
        max_length=256,
        description="源包内容指纹；与会话已有指纹不同时自动作废旧会话并按新基线重建",
    )


class DeliverResponse(BaseModel):
    """补交付的签发结果。

    ``already_delivered`` 用于让前端区分"这次真的开了个新会话"与"早传过了"，
    避免把幂等短路误报成"上传成功"。
    """

    already_delivered: bool = False
    delivery_status: str = "none"
    delivery_attempts: int = 0
    upload: UploadInitResponse
    source_path: str | None = None


class UploadStatusResponse(BaseModel):
    upload_id: str
    # 会话代际：前端用它判断"看到的作业结果是否属于当前会话"。
    delivery_epoch: int = 0
    # 续签的短期令牌：断点续传重试时客户端需要重新携带它。
    # 以前这个接口不返回 token，于是"续传刷新"那一步必然把 token 丢成空串，
    # 表现为 bridge 立刻回 "task_id 与 upload_token 必填"（2026-10-27 现场）。
    upload_token: str = Field(description="数据面直连用的短期 token，绑定 task_id（每次查询重新签发）")
    chunk_size: int
    part_count: int
    total_size: int
    uploaded_parts: list[int]
    missing_parts: list[int]


class UploadPartResponse(BaseModel):
    upload_id: str
    part_number: int
    size: int
    sha256: str
    uploaded_parts: int
    part_count: int


class UploadCompleteRequest(BaseModel):
    """``parts`` 省略时按 1..part_count 顺序合并；``sha256``/``size`` 用于最终校验。"""

    parts: list[int] | None = None
    sha256: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    size: int | None = Field(default=None, ge=1)

    @field_validator("sha256", mode="before")
    @classmethod
    def _empty_sha256_as_none(cls, value: object) -> object:
        """空串等同于"未声明"。

        为什么必须在服务端兼容：客户端（terminal_bridge）收尾时按固定结构发
        ``{"parts": ..., "size": ..., "sha256": ""}``，而 ``pattern`` 只接受 64 位
        hex，空串会在**请求体校验层**直接 422——业务代码根本没被调用，现场只能
        看到"平台收尾失败 HTTP 422"，15 个分片白传（2026-10-27 现场：1.4 GB）。

        只在服务端放宽而不是指望客户端改：客户机上的 bridge 是独立二进制，
        平台发布不会更新它，兼容旧客户端必须落在服务端。
        """
        if isinstance(value, str) and not value.strip():
            return None
        return value


class UploadCompleteResponse(BaseModel):
    upload_id: str
    object_key: str
    size: int
    sha256: str
    part_count: int
    # 平台对整包的最终结论：只有客户端声明过摘要并核对通过才是 verified。
    integrity_state: str = "unverified"
