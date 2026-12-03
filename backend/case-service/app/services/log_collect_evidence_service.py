"""日志收集证据数据面的票据与产物判定。

第一性原理：bridge 只能上报「观测事实」，不能上报「结论」。
包质量、网络分级这类结论必须由平台按事实推导，否则一个老版本或异常
bridge 就能把 608 字节空壳包标成成功——那正是 Q2026111200624 的形态。
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import json
import re
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import text

from ..config import settings
from ..domain.log_collect_display_generated import ARTIFACT_REASON_CODES, MIN_ARCHIVE_BYTES

# 采集 + 打包 + 交付可能跨小时，票据必须覆盖整趟任务生命周期；
# 仍远短于上传令牌（按天计），且绑定 task_id，泄露也只影响单个任务。
_TICKET_TTL_SECONDS = 24 * 3600
_PROBE_TICKET_TTL_SECONDS = 600
_MAX_BANDWIDTH_BYTES = 4 * 1024 * 1024

# S1–S6 阶段序：服务端据此拒绝迟到的低阶快照，避免阶段条在 S6 与 S4 之间跳变。
_STAGE_RANK = {"S1": 1, "S2": 2, "S3": 3, "S4": 4, "S5": 5, "S6": 6}

# 同阶段运行态单调序：防止同秒碰撞或重试乱序把 S5 completed 写回 S5 uploading。
_STATUS_RANK = {
    "pending": 1,
    "probing": 2,
    "installing": 3,
    "collecting": 4,
    "packaging": 5,
    "uploading": 6,
    "completed": 7,
}


@dataclass(frozen=True)
class EvidenceTicketClaims:
    """证据票据声明。``client_id``/``client_epoch`` 缺省表示旧版票据（仅绑定 task_id）。"""

    bound_id: str
    expires_at: int
    client_id: str | None = None
    client_epoch: int | None = None


class LogCollectEvidenceTicket:
    """短期票据：绑定 ``bound_id``（task_id 或 probe_id），不依赖任何存储元数据。

    为什么不复用上传令牌：``verify_token`` 要读会话 meta 里的代际，
    而网络探测发生在采集下发之前，会话根本不存在；硬复用会全部 401。

    2026-11-29 起新签票据额外携带 ``client_id`` 与 ``client_epoch``（v2 前缀）：
    多客户端接管后，旧客户端的票据必须立刻失效，否则 ``client_epoch`` 只是
    数据库里的一个装饰数字，而不是 fencing token。旧版两段式票据继续可验，
    但语义上等同「任务创建者」——由写入方按 active client 再判一次。
    """

    @staticmethod
    def _secret() -> bytes:
        raw = settings.LOG_COLLECT_UPLOAD_SECRET or settings.INTERNAL_API_TOKEN
        return hashlib.sha256(f"log-collect-evidence:{raw}".encode()).digest()

    def issue(
        self,
        bound_id: str,
        *,
        probe: bool = False,
        client_id: str | None = None,
        client_epoch: int | None = None,
    ) -> str:
        ttl = _PROBE_TICKET_TTL_SECONDS if probe else _TICKET_TTL_SECONDS
        expires_at = int(time.time()) + ttl
        cid = (client_id or "").strip()
        epoch = int(client_epoch) if client_epoch is not None else 0
        if cid and epoch >= 1:
            encoded = base64.urlsafe_b64encode(cid.encode("utf-8")).decode("ascii").rstrip("=")
            payload = f"evidence:{bound_id}:{expires_at}:{cid}:{epoch}"
            prefix = f"v2.{expires_at}.{encoded}.{epoch}"
        else:
            # 未拿到真实 client_epoch（如 probe 票据或登记降级）时只签旧两段式票据，
            # 绝不签出 epoch=0 的伪 v2 票据绕过代际 fencing。
            payload = f"evidence:{bound_id}:{expires_at}"
            prefix = str(expires_at)
        signature = hmac.new(self._secret(), payload.encode("utf-8"), hashlib.sha256).hexdigest()
        return f"{prefix}.{signature}"

    def verify(self, bound_id: str, token: str) -> EvidenceTicketClaims | None:
        """验签并返回声明；签名、格式或有效期不合法一律返回 ``None``。"""
        parts = (token or "").split(".")
        client_id: str | None = None
        client_epoch: int | None = None
        if len(parts) == 2:
            expires_text, signature = parts
            payload = f"evidence:{bound_id}:{expires_text}"
        elif len(parts) == 5 and parts[0] == "v2":
            _, expires_text, encoded, epoch_text, signature = parts
            if not epoch_text.isdigit():
                return None
            try:
                padded = encoded + "=" * (-len(encoded) % 4)
                client_id = base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
            except (binascii.Error, UnicodeDecodeError, ValueError):
                return None
            if not client_id:
                return None
            client_epoch = int(epoch_text)
            if client_epoch < 1:
                return None
            payload = f"evidence:{bound_id}:{expires_text}:{client_id}:{client_epoch}"
        else:
            return None
        if not expires_text.isdigit() or not signature:
            return None
        expires_at = int(expires_text)
        if expires_at < int(time.time()):
            return None
        expected = hmac.new(self._secret(), payload.encode("utf-8"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature, expected):
            return None
        return EvidenceTicketClaims(
            bound_id=str(bound_id),
            expires_at=expires_at,
            client_id=client_id,
            client_epoch=client_epoch,
        )


async def authorize_evidence_writer(
    session: Any,
    task_id: Any,
    claims: EvidenceTicketClaims,
) -> tuple[bool, str]:
    """判定票据持有者是否仍有权写该任务证据。

    规则（与接管语义对齐）：
    - 工单尚无 active client（首次采集、接管表未建立）→ 放行，保持向旧流程兼容；
    - 有 active client 时，写入者必须是它；旧版两段式票据按 ``task.created_by`` 认人；
    - 凡 v2 票据均携带真实 ``client_epoch >= 1``，必须严格等于当前 active epoch，
      同客户端被接管或重签后旧代际票据立即失效。
    """
    row = (
        await session.execute(
            text(
                """
                SELECT t.created_by,
                       c.client_id AS active_client_id,
                       c.client_epoch AS active_client_epoch
                FROM log_collect_task t
                LEFT JOIN case_log_collect_client c
                       ON c.case_id = t.case_id AND c.is_active = true
                WHERE t.task_id = :task_id
                LIMIT 1
                """
            ),
            {"task_id": str(task_id)},
        )
    ).mappings().first()
    if row is None:
        return False, "task_missing"
    active_client_id = row["active_client_id"]
    if active_client_id is None:
        return True, "no_active_client"
    writer = claims.client_id or row["created_by"]
    if writer != active_client_id:
        return False, "not_active_client"
    if claims.client_epoch is not None and int(claims.client_epoch) != int(row["active_client_epoch"] or 0):
        return False, "stale_client_epoch"
    return True, "ok"


def resolve_runtime_stage(
    *,
    current_stage: str | None,
    incoming_stage: str,
    incoming_status: str | None,
    recoverable: bool,
) -> tuple[str, bool]:
    """解析应落库的阶段，返回 ``(stage, regressed)``。

    不可自愈失败允许落在当前失败阶段（用于定界）；其余写入只允许阶段前进。
    迟到的 S4 快照不能把已经 S6 的任务改回 S4——那会让客户看到阶段条倒退。
    """
    incoming = str(incoming_stage or "").upper()
    if incoming_status == "failed" and not recoverable:
        return incoming, False
    current = str(current_stage or "").upper()
    if _STAGE_RANK.get(incoming, 0) < _STAGE_RANK.get(current, 0):
        return current, True
    return incoming, False


def resolve_runtime_status(
    *,
    current_status: str | None,
    incoming_status: str | None,
    recoverable: bool,
) -> tuple[str, bool]:
    """解析应落库的运行态 status，返回 ``(status, regressed)``。

    同一阶段（如 S5 内 ``completed`` 与 ``uploading``）或同秒碰撞/缺省 ``observed_at`` 时，
    仅靠阶段序挡不住状态回退；必须对正向运行态同步强制单调不回退。
    """
    current = str(current_status or "").strip().lower()
    incoming = str(incoming_status or "").strip().lower()
    if not incoming:
        return current, False
    if incoming == "failed":
        if recoverable:
            return current, False
        return "failed", False
    if current == "failed":
        # 失败态不由运行态上报翻回运行中（转正只能走 log-server 归档权威或人工操作）
        return current, False
    if incoming not in _STATUS_RANK:
        return current, False
    if _STATUS_RANK[incoming] < _STATUS_RANK.get(current, 0):
        return current, True
    return incoming, False


def derive_manifest_quality(
    *,
    archive_size: int | None,
    entry_count: int,
    entry_total_bytes: int,
    readable: bool,
    archive_health: str | None = None,
) -> tuple[str, str]:
    """从中央目录事实推导产物质量，返回 ``(quality, reason)``。

    只读 zip 中央目录，绝不用 ``unzip -t`` 判完整性：客户包全条目加密，
    密码不对时 ``unzip -t`` 会把一个完全正常的包报成损坏。

    ``archive_health`` 是上报端（桥/5888 探测）给出的自证结论，仅用于区分
    「包不存在」与「包在但读不出」这两种都表现为 readable=False 的物理事实。
    readable=False 时不能一律判 unreadable：零产物被写成 LC-TRANSFER-014
    （包内容无法读取）会给出「请重新收集」的建议，与同单 archive_missing 的
    「不要重复收集」直接矛盾（2026-12-03 Q2026120301306）。
    """
    if not readable:
        if str(archive_health or "").strip().lower() == "missing":
            return "invalid", "missing"
        if archive_size is None or archive_size <= 0:
            # 没体积又读不出：物理上就是没有可读产物。
            return "invalid", "missing"
        return "invalid", "unreadable"
    if archive_size is None or archive_size <= 0:
        return "invalid", "missing"
    if archive_size < MIN_ARCHIVE_BYTES:
        return "invalid", "too_small"
    if entry_count <= 0:
        return "invalid", "empty_archive"
    if entry_total_bytes < MIN_ARCHIVE_BYTES and entry_count <= 2:
        return "invalid", "metadata_only"
    if entry_total_bytes < MIN_ARCHIVE_BYTES:
        # 包够大但条目总字节很小（填充/伪装包）不能判成功，也不能武断判失败。
        return "suspect", "content_too_small"
    if entry_count < 3:
        return "suspect", "entry_count_low"
    return "ok", "ok"


_SP_HOST_ENTRY = re.compile(r"^sp_(\d{1,3}(?:\.\d{1,3}){3})\.(?:tgz|tar\.gz|zip)$")


def artifact_reason_code(quality: str, reason: str) -> str:
    """产物原因 → 规范错误码（空包体检的错误码细分）。

    只认契约里的 ``artifact_reason_code`` 映射，不在代码里另写一张表：
    阈值与码的对应关系一旦两处维护，必然出现「同一种空包两个码」。

    ``quality`` 为 unknown / 原因为 not_inspected 时返回空串——**没探测过就没有结论**，
    不能借默认码把「未探测」说成「包坏了」。
    """
    normalized_quality = str(quality or "").strip().lower()
    if normalized_quality in ("", "unknown"):
        return ""
    return str(ARTIFACT_REASON_CODES.get(str(reason or "").strip(), "") or "")


def reconcile_manifest_hosts(
    expected_hosts: list[str] | None,
    entry_names: list[str],
) -> tuple[list[str], list[str]]:
    """把「目标节点集合」与产物条目对账，返回 ``(missing, unexpected)``。

    第一性原理：acli 的 100% 只代表它自己跑完了，不代表每台都产出了 tgz。
    Q2026112300134 现场 6 台只生成 3 个 ``sp_<ip>.tgz``，中央目录质量仍是 ok。
    只有把创建时的目标快照与条目名做差集，才能把「假完成」变成可见事实。

    只用创建时快照，不用当前节点列表：采集中被移出目标的节点不应算缺失。
    """
    if not expected_hosts:
        return [], []
    expected = {str(host).strip() for host in expected_hosts if str(host).strip()}
    present: set[str] = set()
    for name in entry_names:
        match = _SP_HOST_ENTRY.match(str(name or "").strip())
        if match:
            present.add(match.group(1))
    return sorted(expected - present), sorted(present - expected)


def probe_grade(*, reachable: bool, loss_rate: Any, rtt_avg_ms: Any, jitter_ms: Any) -> str:
    """网络分级：事实 → 档位，客户端不上传 grade 结论。

    阈值按「能否稳定承载 GiB 级包」划分，而非通用网页体验：
    丢包 >2% 或平均 RTT >200ms 直接判较差，抖动 >80ms 判一般。
    """
    if not reachable:
        return "poor"

    def as_float(value: Any) -> float | None:
        try:
            return float(value) if value is not None else None
        except (TypeError, ValueError):
            return None

    loss = as_float(loss_rate)
    rtt = as_float(rtt_avg_ms)
    jitter = as_float(jitter_ms)
    if (loss is not None and loss > 0.02) or (rtt is not None and rtt > 200):
        return "poor"
    if (loss is not None and loss > 0.005) or (rtt is not None and rtt > 80) or (jitter is not None and jitter > 80):
        return "fair"
    if loss is None and rtt is None and jitter is None:
        return "unknown"
    return "good"


async def persist_artifact_manifest(
    session: Any,
    task: Any,
    *,
    source: str,
    archive_path: str | None,
    archive_size: int | None,
    archive_sha256: str | None,
    entries: list[dict[str, Any]],
    entry_count: int,
    entry_total_bytes: int,
    has_encrypted: bool,
    readable: bool,
    evidence_extra: dict[str, Any] | None,
    expected_hosts: list[str] | None,
    trace_id: str = "",
) -> dict[str, Any]:
    """把一次产物清单落库（清单表 + 任务行快照），返回派生结论。

    为什么抽成服务层：内容事实有两个来源——bridge 读节点包、平台读 5888 归档件
    （P1 上传成功后节点包自删，只能从后者拿）。两条来源必须用**同一套**质量派生
    与同一条写库语句，否则「同一份包、两个结论」只取决于谁先上报。

    契约（勿改）：
    * 质量一律由平台按事实推导，调用方上传的质量/结论字段必须忽略；
    * 清单快照无条件写，质量保留「已 ok 不被更差结论覆盖」的语义。
    """
    quality, reason = derive_manifest_quality(
        archive_size=archive_size,
        entry_count=entry_count,
        entry_total_bytes=entry_total_bytes,
        readable=readable,
        archive_health=str((evidence_extra or {}).get("archive_health") or "") or None,
    )
    missing_hosts, unexpected_hosts = reconcile_manifest_hosts(
        expected_hosts,
        [str(entry.get("name") or "") for entry in entries if isinstance(entry, dict)],
    )
    if quality == "ok" and missing_hosts:
        quality, reason = "incomplete", "missing_hosts"
    artifact_code = artifact_reason_code(quality, reason)
    case_id = task.get("case_id") if isinstance(task, dict) else getattr(task, "case_id", None)
    task_id = task.get("task_id") if isinstance(task, dict) else getattr(task, "task_id", None)
    params = {
        "task_id": str(task_id),
        "case_id": case_id,
        "trace_id": trace_id,
        "artifact_code": artifact_code,
        "source": source,
        "archive_path": archive_path,
        "archive_size": archive_size,
        "archive_sha256": archive_sha256,
        "entry_count": entry_count,
        "entry_total_bytes": entry_total_bytes,
        "entries": json.dumps(entries[:500], ensure_ascii=False),
        "has_encrypted": has_encrypted,
        "quality": quality,
        "reason": reason,
        "evidence": json.dumps(
            {
                "min_archive_bytes": MIN_ARCHIVE_BYTES,
                "readable": readable,
                "declared_entries": len(entries),
                "source": source,
                **(evidence_extra or {}),
            },
            ensure_ascii=False,
        ),
        # 客户面板轮询只拿任务行：证据回传成功这件事必须能直接从 detail 读到，
        # 否则 S7 只能靠 quality 猜，永远不会变成「成功」（Q2026110302166）。
        "manifest_snapshot": json.dumps(
            {
                "received": True,
                "source": source,
                "quality": quality,
                "reason": reason,
                "entry_count": entry_count,
                "entry_total_bytes": entry_total_bytes,
                "has_encrypted": has_encrypted,
                "readable": readable,
                "expected_hosts": expected_hosts or [],
                "missing_hosts": missing_hosts,
                "unexpected_hosts": unexpected_hosts,
                "inspected_at": datetime.now(UTC).isoformat(),
                "trace_id": trace_id,
            },
            ensure_ascii=False,
        ),
    }
    result = await session.execute(
        text(
            """
            INSERT INTO log_collect_artifact_manifest
                (task_id, case_id, trace_id, source, archive_path, archive_size,
                 archive_sha256, entry_count, entry_total_bytes, entries, has_encrypted,
                 quality, reason, evidence)
            VALUES
                (:task_id, :case_id, :trace_id, :source, :archive_path, :archive_size,
                 :archive_sha256, :entry_count, :entry_total_bytes, CAST(:entries AS jsonb),
                 :has_encrypted, :quality, :reason, CAST(:evidence AS jsonb))
            ON CONFLICT DO NOTHING
            RETURNING manifest_id
            """
        ),
        params,
    )
    inserted = result.first()
    # 重新探测（例如修复后重采）必须允许覆盖旧结论，否则质量永远锁死在第一次。
    await session.execute(
        text(
            """
            UPDATE log_collect_artifact_manifest
            SET archive_size = :archive_size, entry_count = :entry_count,
                entry_total_bytes = :entry_total_bytes, entries = CAST(:entries AS jsonb),
                has_encrypted = :has_encrypted, quality = :quality, reason = :reason,
                evidence = CAST(:evidence AS jsonb), inspected_at = CURRENT_TIMESTAMP
            WHERE task_id = :task_id AND source = :source
              AND COALESCE(archive_sha256, '') = COALESCE(:archive_sha256, '')
            """
        ),
        params,
    )
    # jsonb_build_object 的参数是多态 any：绑定参数若只出现在这里，asyncpg 无法
    # 推断类型（IndeterminateDatatypeError: could not determine data type of parameter）。
    # quality/reason 必须显式 CAST AS text 给定类型（Q2026111700614 现场 500 根因）。
    await session.execute(
        text(
            """
            UPDATE log_collect_task
            SET detail = (
                    COALESCE(detail, '{}'::jsonb)
                    || jsonb_build_object(
                        'artifact_manifest', CAST(:manifest_snapshot AS jsonb))
                    || CASE
                           WHEN (detail ->> 'artifact_quality' IS DISTINCT FROM 'ok'
                                 OR :quality = 'ok')
                           THEN jsonb_build_object(
                               'artifact_quality', CAST(:quality AS text),
                               'artifact_reason', CAST(:reason AS text),
                               'artifact_code', NULLIF(CAST(:artifact_code AS text), ''),
                               'artifact_evidence', CAST(:evidence AS jsonb))
                           ELSE '{}'::jsonb
                       END
                ) - 'evidence_error',
                updated_at = CURRENT_TIMESTAMP
            WHERE task_id = :task_id
            """
        ),
        params,
    )
    await session.commit()
    return {
        "quality": quality,
        "reason": reason,
        "artifact_code": artifact_code,
        "missing_hosts": missing_hosts,
        "unexpected_hosts": unexpected_hosts,
        "id": str(inserted[0]) if inserted else None,
        "duplicate": inserted is None,
    }


MAX_BANDWIDTH_BYTES = _MAX_BANDWIDTH_BYTES
