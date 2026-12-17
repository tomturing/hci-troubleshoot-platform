"""日志服务器归档件的统一判据（P1/P2 共用）。

第一性原理：平台不持有 P1 的源包副本，P2 的出站摘要也不能证明落盘后的字节仍完整；
唯一能回答"包是否在日志服务器落盘"的是 5888 的 ``/archive_status``。该端点只回报
O(1) 可得的落盘事实（存在、体积、mtime），不回摘要——大包现算 sha256 会阻塞其它上传。
因此判据只用这些事实，不伪造字节级完整性结论。
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta
from typing import Any

# 5888 与平台未必严格对时；只拦"包在任务创建前很久就存在"的历史同名包错配。
ARCHIVE_LOOKBACK_SECONDS = 300


def judge_archive(
    task: Any,
    archive: Mapping[str, Any],
    expected_size: int | None,
    *,
    expected_size_trustworthy: bool = True,
) -> tuple[bool, str, int | None, datetime | None]:
    """返回 (是否确认落地, 原因码, 实际大小, 归档时间)。

    - ``archive_missing``：5888 明确回 found=false；
    - ``archive_size_invalid``：落盘体积缺失或非法；
    - ``stale_archive``：包 mtime 早于任务创建太久，规范名下挂的还是上一轮的历史包。
      **瞬态**：5888 收完整包才把规范名切到新包，新包上传期间规范名仍指向旧包，
      所以"旧包 + 体积不够"首先说明的是"新包还没发布"，不是"本次包被截断"
      （2026-11-17 Q2026111700614：4.95 GB 新包上传中，核验读到 14:31 的 314 MB
      旧包，被旧顺序误判 size_mismatch，客户看到红卡时包正在落地）；
    - ``size_mismatch``：包在任务窗口内发布但体积小于**可信**记录值（截断只可能变小），
      确定性否定；
    - ``archive_size_untrusted``：体积小于记录值，但记录值来自采集过程中的观测，
      无法证明属于本次任务。同工单换模块重收时，固定路径上残留的上一批次包会被
      stat 成本次产物（Q2026112700769：旧包 4.17 GiB 压住新包 146 MiB）；
      这类结论只作待核对，不能按截断报红卡；
    - ``verified``：存在、体积够、时间对得上。

    体积不要求相等：expected_size 可能是插件自删前的峰值观测，强求相等会把完整包
    判成失败（2026-11-10 Q2026111000243 事故）。
    """
    if not archive.get("found"):
        return False, "archive_missing", None, None

    archived_size = archive.get("size")
    if not isinstance(archived_size, int) or archived_size <= 0:
        return False, "archive_size_invalid", None, None

    mtime = archive.get("mtime")
    archived_at: datetime | None = None
    if isinstance(mtime, (int, float)):
        archived_at = datetime.fromtimestamp(int(mtime), tz=UTC)

    # 时间判定必须先于体积判定：历史包几乎必然也更小，先查体积会把
    # "新包还没发布"误报成"本次包被截断"，两类结论的处置完全不同。
    created_at = getattr(task, "created_at", None)
    if created_at is not None:
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=UTC)
        if archived_at is not None and archived_at < created_at - timedelta(seconds=ARCHIVE_LOOKBACK_SECONDS):
            return False, "stale_archive", archived_size, archived_at

    if expected_size is not None and archived_size < expected_size:
        # 只有「确认体积」才能证明落盘包被截断；采集过程中的观测可能来自同工单
        # 上一批次残留在固定路径上的旧包，直接判截断会把完整包误报成红卡。
        # 此时降级为待核对（archive_size_untrusted），既不红卡也不写 delivered。
        if not expected_size_trustworthy:
            return False, "archive_size_untrusted", archived_size, archived_at
        return False, "size_mismatch", archived_size, archived_at

    return True, "verified", archived_size, archived_at


def is_size_only_backfill(
    *,
    incoming_size: int | None,
    incoming_sha256: str | None,
    current_size: int | None,
    current_object_size: int | None,
    current_sha256: str | None,
    integrity_state: str | None,
    completes_artifact: bool,
) -> bool:
    """判断「只带体积、无摘要」的写入是否属于同路径串味，需要拦下。

    事实基础：节点压缩包路径按工单号固定 ``<log_collect>/<case_id>.zip``。同一工单
    换模块重收时，新包落在旧任务用过的**同一路径**上；而「按路径 stat 体积」的探测
    只答"这个路径现在多大"，答不了"这份包是不是本任务产出的"。于是零产物的旧任务
    会被回填成新包的字节数，配合 ``completed`` 在页面上显示成一次成功采集
    （Q2026120301306：``f39fc5b2`` 从未出包，却被写入 1.25 GiB）。

    判据（全部满足才拦，避免误伤正常登记）：

    1. 本次只带了体积，未带 ``archive_sha256``——有摘要才有归属证明；
    2. 本任务此前没有任何体积（``archive_size``/``object_size`` 皆空）——
       已有体积说明是本任务自己的包，后续刷新属正常；
    3. ``integrity_state`` 不是 ``verified``——已核验产物是权威事实；
    4. 本次写入不是「首次登记产物」——若同一请求同时给出产物路径/摘要等归属证据
       （P1/P2 正常完成登记），体积就是包的伴生事实，不拦。

    平台侧真正可信的体积来源（P2 分片合并、5888 归档件扫描、evidence 核验）
    都会带 ``archive_sha256`` 或 ``archive_bind_key``，因此不会被这条拦下。
    """
    if incoming_size is None or int(incoming_size) <= 0:
        return False
    if incoming_sha256 or current_sha256:
        return False
    if str(integrity_state or "") == "verified":
        return False
    if current_size or current_object_size:
        return False
    return not completes_artifact


# 交付路径的两种事实强度：``bridge_relay`` 由平台自己执行并记账，是硬事实；
# ``acli_direct`` 在多数上报里只是「创建时选的路」，节点是否真按它走不得而知。
_DELIVERY_FACT_MODES = frozenset({"bridge_relay"})


def resolve_delivery_mode_write(
    *,
    current_mode: str | None,
    incoming_mode: str | None,
    switched_from: str | None = None,
) -> tuple[bool, str]:
    """判断本次上报的 ``upload_mode`` 能否写进任务行，返回 ``(可写, 原因)``。

    事实基础：``log_collect_task.upload_mode`` 一列同时承载两种语义——

    1. **计划值**：用户建任务时选的路径（``request`` 快照里也有）；
    2. **事实值**：这次字节实际怎么到的平台。

    终端桥的 ``log_collect_runtime`` 观测协程每 10 秒把启动配置里的
    ``cfg.UploadMode`` 原样回传（``ClassifyRuntimeFromProgress`` 无条件填
    ``UploadMode``）。那只是**下发时的计划值**，不含任何「实际走了哪条路」的事实：
    SSH 重连接管时它甚至由 ``RemoteURL`` 是否存在反推而来。而 P1 失败后的自动
    降级 P2（``begin_delivery`` / 前端 PATCH 写 ``bridge_relay``）是**平台自己
    发起并记账**的硬事实。二者方向不对称，绝不能互相覆盖：

    - 迟到的 ``acli_direct`` 覆盖已确定的 ``bridge_relay`` → 单子里写着"直传"，
      字节却全在平台分片目录里，2026-12-14 Q2026121400174 现场即此形态；
    - 反过来 ``bridge_relay`` 覆盖 ``acli_direct`` 是合法的（降级是真的发生了），
      因此只拦前者，且仅在``bridge_relay`` 已经是当前值或已有降级标记时。

    判据（全部满足才拦）：入参是 ``acli_direct``、当前值已是 ``bridge_relay``
    （或 detail 已记 ``upload_mode_switched_from``）、且本次不是用户显式切换。
    其它情况一律放行，避免把真实降级/历史修正挡在外面。
    """
    mode = str(incoming_mode or "").strip()
    if not mode:
        return False, "empty"
    if mode in _DELIVERY_FACT_MODES:
        return True, "fact_mode"
    current = str(current_mode or "").strip()
    if current in _DELIVERY_FACT_MODES:
        return False, "relay_is_fact"
    if str(switched_from or "").strip():
        return False, "switched_recorded"
    return True, "no_conflict"


# ── P1 直传失败证据（节点自报 upload_state）──────────────────────────────────
# 为什么要落证据：节点 acli 明确报「upload_state=失败」时上传已经结束且失败，
# 5888 永远不会再出现归档件。旧实现只认 archive_missing 快照并等满 10 分钟窗口，
# 把结论归因到 LC-5888-004（「等待10分钟后日志服务器仍未发布归档件」），
# 让用户对着一条已知失败干等，还把处置方向甩给管理员核对 5888
# （2026-12-17 Q2026121600687：acli 直传未携带认证头被 5888 401 拒绝）。
# 与前端 logCollectSync.classifyUploadState 同口径：先判失败再判成功、中英双语。
_UPLOAD_STATE_FAILED_TOKENS = (
    "失败",
    "错误",
    "异常",
    "fail",
    "error",
    "unauthorized",
    "timeout",
    "abnormal",
)
_UPLOAD_STATE_DELIVERED_TOKENS = (
    "成功",
    "success",
    "succeed",
    "complete",
    "finished",
    "done",
)
# 凭据脱敏：票据/Authorization 值绝不能随 upload_error 落进任务 detail 或展示层。
_SECRET_TOKEN_PATTERN = re.compile(
    r"(?i)(bearer\s+)[A-Za-z0-9._~+/=-]+|(p1\.v1\.)[A-Za-z0-9._~+/=-]+"
)
_UPLOAD_STATE_RAW_MAX_LEN = 200
_UPLOAD_ERROR_MAX_LEN = 300


def classify_upload_state(raw: str | None) -> str:
    """把 acli 的 ``upload_state`` 原文归为 delivered / failed / unknown。

    与前端 ``logCollectSync.classifyUploadState`` 同口径：先判失败再判成功、
    中英双语。判据一漂就会出现「界面说成功、平台说失败」的双源矛盾
    （2026-11-06 英文环境 ``Status: Success`` 判不出已交付的现场）。
    """
    text = (raw or "").strip()
    if not text:
        return "unknown"
    lower = text.lower()
    if any(token in text or token in lower for token in _UPLOAD_STATE_FAILED_TOKENS):
        return "failed"
    if any(token in lower for token in _UPLOAD_STATE_DELIVERED_TOKENS):
        return "delivered"
    return "unknown"


def sanitize_upload_error(raw: str | None) -> str:
    """压缩空白、脱敏凭据并截断节点上传失败原因，保证可展示可留档。"""
    text = " ".join((raw or "").split())
    if not text:
        return ""
    text = _SECRET_TOKEN_PATTERN.sub(lambda m: f"{m.group(1) or m.group(2)}***", text)
    return text[:_UPLOAD_ERROR_MAX_LEN]


def build_p1_upload_check(
    upload_state: str | None,
    upload_error: str | None,
    *,
    source: str,
    observed_at: datetime,
) -> dict[str, Any] | None:
    """节点自报上传失败时构造证据快照；非明确失败返回 None（不写库）。

    只由服务端分类落库：前端/桥只能转述 ``upload_state`` 原文，不能直接声称失败；
    ``source`` 记录证据入口（verify_archive / runtime_state），便于事后追责。
    """
    if classify_upload_state(upload_state) != "failed":
        return None
    return {
        "status": "failed",
        "upload_state": " ".join((upload_state or "").split())[:_UPLOAD_STATE_RAW_MAX_LEN],
        "upload_error": sanitize_upload_error(upload_error),
        "source": str(source or "")[:32],
        "observed_at": observed_at.isoformat(),
    }


def p1_upload_failed(task: Any) -> bool:
    """任务详情里是否已有节点自报 P1 上传失败的证据。"""
    detail = task.get("detail") if isinstance(task, Mapping) else getattr(task, "detail", None)
    if not isinstance(detail, Mapping):
        return False
    check = detail.get("p1_upload_check")
    if not isinstance(check, Mapping):
        return False
    status = str(check.get("status") or "").strip().lower()
    if status == "failed":
        return True
    if status:
        return False
    # 兼容缺 status 的历史/手工快照：按原始 upload_state 同口径分类。
    return classify_upload_state(str(check.get("upload_state") or "")) == "failed"
