"""采集告警抽取：从节点日志里找出「交付成功但产物可能不完整」的证据。

第一性原理：
    P2 的 sha256 只证明「平台副本 == 节点源包」，不证明「源包内容有效」。
    acli 打包时的 I/O 错误会在源包内部留下坏块，摘要却一致——这类缺陷
    只能从 acli 自己的运行日志里发现。本模块把该日志转成结构化告警，
    让平台在「已交付」之外还能说清「采集时有损失」。

对抗性审查：
    - 只认采集插件日志（collection_log.log）：acli.log 里大量 SF_DCODE
      ERROR 是命令非零退出的正常噪音，绝不能上屏淹没客户；
    - 只认 `failed add ... to tar` 这一类实质失败；get_gpuinfo exit 1、
      HCI not update、tls_relaxed 等全部忽略；
    - EIO 与 not exists 分开：前者 tarfile.add 已写 header 但 copyfileobj
      中途失败，会写坏 tar 流；后者只是跳过文件，结构仍完整；
    - 正文有界（单文件 2 MiB 已是平台上限）、证据行截断，防止 detail 膨胀；
    - 幂等：同 source 的旧告警由本次重算替换，重采干净后告警自然消失。
"""

from __future__ import annotations

import re
from datetime import UTC, datetime
from typing import Any

# 只有采集插件自己的日志能产生采集告警；acli.log / cmd_output 不算。
COLLECTION_LOG_SUFFIX = "/plugins/log_collect/collection_log.log"

MAX_ALERTS = 20
MAX_EVIDENCE_LINE = 500

# `failed add <path> to tar, error: <reason>` 是 single_collect.py:265 的统一文案。
_FAILED_ADD_RE = re.compile(
    r"failed add\s+(?P<path>\S+)\s+to tar,\s*error:\s*(?P<reason>.+)$",
    re.IGNORECASE,
)
# EIO：tarfile.add 已写 header，copyfileobj 中途失败 → tar 流被写坏。
_IO_RE = re.compile(r"Errno\s+5|Input/output error", re.IGNORECASE)
# 失效链接/已移除文件：add 之前就抛错，header 未落盘 → tar 流不受影响。
_MISSING_RE = re.compile(r"not exists|No such file or directory", re.IGNORECASE)

CODE_IO = "LC-COLLECT-001"
CODE_PARTIAL = "LC-COLLECT-002"
# 打包阶段写盘失败：包根本不存在。与 001/002 的区别是「有没有产物」，
# 归因也不同（002 说"本次仍可用"，这个必须重采），所以必须是独立的码。
CODE_PACKAGE_FAILED = "LC-COLLECT-003"

# `use zip compress dir: <dir>, code: <n>, error: <stderr>` 是 sfd_main.py:698 的文案。
# 完成信号早于打包：插件打包失败后仍会打印 `cluster task collect success!`，
# 平台据此把任务写成 completed/100%，于是一条零产物的记录看起来"成功"
# （2026-12-03 Q2026120301306）。这条规则是云端唯一能自己发现该形态的入口。
_ZIP_FAIL_RE = re.compile(
    r"use zip compress dir:\s*(?P<dir>\S+?),\s*code:\s*(?P<code>-?\d+)(?:,\s*error:\s*(?P<reason>.*))?$",
    re.IGNORECASE,
)
# 打包失败的第二处证据：压缩包根本不存在，chmod 必然报 cannot access。
_ZIP_MISSING_RE = re.compile(
    r"chmod\s+777\s+'(?P<path>[^']*\.zip)'[^\n]*cannot access",
    re.IGNORECASE,
)

# Info-ZIP 退出码语义：判死因时不能只看到"失败"两个字。
#   14 ZE_WRITE  写目标文件失败（磁盘满/配额/只读）
#   15 ZE_CREAT  无法创建目标文件（父目录缺失/无权限）
#   18 ZE_READ   读源文件失败
#   130/137/143 是 shell 收到信号后的通用退出码（128+signal），不是 zip 自己的
#   错误码：143=SIGTERM（插件的 1000 秒超时就是发这个）、137=SIGKILL、130=SIGINT。
#   这类退出只说明"命令被中断"，**不证明产物不存在**——Q2026121000717 的
#   zip 143 之后包照样落盘 25 GB 且可读。把它们当写盘失败会让页面误报
#   "节点写盘空间不足、请重采"，掩盖真正的交付故障（客户机磁盘满/节点断连）。
_ZIP_EXIT_HINTS = {
    14: "ZE_WRITE 写目标失败（常见：磁盘空间不足、配额、只读挂载）",
    15: "ZE_CREAT 无法创建目标文件（常见：父目录缺失或无写权限）",
    18: "ZE_READ 读取源文件失败",
    130: "SIGINT 中断（128+2），命令被外部终止，不代表产物不存在",
    137: "SIGKILL 强杀（128+9），命令被外部终止，不代表产物不存在",
    143: "SIGTERM 超时终止（128+15），常见为插件 zip 超时，不代表产物不存在",
}
# 信号类退出码：只记录中断事实，不据此判定"包未生成"。
_INTERRUPTED_ZIP_CODES = frozenset({130, 137, 143})


def _zip_evidence_line(raw: str, code: int, reason: str | None) -> str:
    """打包失败证据行：保留行首与行尾真实死因 + 退出码语义 + stderr。

    节点 sfd_main.py 的 _tail_text 取 zip 输出尾部 2048 字节，多节点/2 天场景
    前半段是大量 `adding: sp_*.tgz`，真正的 `zip I/O error` / `zip error` 在行尾。
    旧实现从头部截 500 字符会把死因整段砍掉，只剩通用 hint，问题仍无法定因
    （Q2026122101095）。这里同时保留行首（目录/退出码）与行尾（真实死因），
    省略中间 adding 列表；早期插件 error 字段为空的事实也继续显式留档。
    """
    raw_line = raw.strip()
    suffix = ""
    hint = _ZIP_EXIT_HINTS.get(code)
    if hint:
        suffix += " | " + hint
    if not str(reason or "").strip():
        suffix += " | 插件未捕获 stderr（error 字段为空）"
    budget = MAX_EVIDENCE_LINE - len(suffix)
    if len(raw_line) > budget:
        head_len = min(160, budget // 3)
        head = raw_line[:head_len]
        tail = raw_line[-(budget - head_len - 5):]
        line = f"{head} ... {tail}"
    else:
        line = raw_line
    return (line + suffix)[:MAX_EVIDENCE_LINE]


def is_collect_alert_source(path: object) -> bool:
    """进程日志路径是否是采集插件日志（唯一可信来源）。"""
    return str(path or "").endswith(COLLECTION_LOG_SUFFIX)


def extract_collect_alerts(
    path: str,
    content: str,
    *,
    collected_at: str | None = None,
    trace_id: str = "",
    node_ip: str = "",
) -> list[dict[str, Any]]:
    """从一段采集日志正文抽取告警。无告警返回空列表（调用方据此清理旧快照）。

    ``content`` 是已解码的 UTF-8 文本；bridge 用 tail -c 取尾部，截断日志里的
    错误行通常仍在窗口内，因此不做「必须从头解析」的假设。
    """
    if not is_collect_alert_source(path) or not content:
        return []
    at = collected_at or datetime.now(UTC).isoformat()
    alerts: list[dict[str, Any]] = []
    package_failed = False
    interrupted_zip = False
    for raw in str(content).splitlines():
        # ── 打包阶段：包压根没生成 ─────────────────────────────────────
        # 这是比"个别文件没加进去"更严重的事实：没有产物，必须重采。
        zip_match = _ZIP_FAIL_RE.search(raw)
        if zip_match:
            code = int(zip_match.group("code"))
            # code=0 是正常打包，只有非零才代表失败。
            if code != 0:
                interrupted = code in _INTERRUPTED_ZIP_CODES
                # 信号类退出（超时/被杀）不判"包未生成"：命令被中断与产物是否
                # 落盘是两件事，必须留给平台侧 archive_bytes/清单去裁定。
                if interrupted:
                    interrupted_zip = True
                else:
                    package_failed = True
                alerts.append(
                    {
                        "code": CODE_PACKAGE_FAILED,
                        "source": str(path),
                        "node_ip": node_ip,
                        "file": zip_match.group("dir"),
                        # 插件把 stderr 打进 error 字段，早期版本为空；两者都要留档，
                        # 否则事后只能看到"失败了"却不知道为什么（Q2026120301306）。
                        "line": _zip_evidence_line(raw, code, zip_match.group("reason")),
                        "exit_code": code,
                        # 供派生层区分"写盘失败"与"中断待核"，历史行缺字段时
                        # 仍按写盘失败处理（保守，避免把真失败放行）。
                        "interrupted": interrupted,
                        "collected_at": at,
                        "trace_id": trace_id,
                    }
                )
            continue
        missing = _ZIP_MISSING_RE.search(raw)
        if missing:
            # chmod 报 cannot access 只作补充证据：若上面已有打包失败行，
            # 它会命中同一个 (code, file) 去重键；否则单独成一条。
            # 超时场景里插件在 zip 被杀后立刻 chmod，此刻包尚未写完/落盘，
            # 这条只能算中断的中间快照，不能再当"包没生成"的独立证据。
            if not interrupted_zip:
                package_failed = True
            alerts.append(
                {
                    "code": CODE_PACKAGE_FAILED,
                    "source": str(path),
                    "node_ip": node_ip,
                    "file": missing.group("path"),
                    "line": raw.strip()[:MAX_EVIDENCE_LINE],
                    "collected_at": at,
                    "trace_id": trace_id,
                }
            )
            continue

        match = _FAILED_ADD_RE.search(raw)
        if not match:
            continue
        reason = match.group("reason")
        if _IO_RE.search(reason):
            code = CODE_IO
        elif _MISSING_RE.search(reason):
            code = CODE_PARTIAL
        else:
            continue
        alerts.append(
            {
                "code": code,
                "source": str(path),
                "node_ip": node_ip,
                "file": match.group("path"),
                "line": raw.strip()[:MAX_EVIDENCE_LINE],
                "collected_at": at,
                "trace_id": trace_id,
            }
        )
    if package_failed:
        # 包没生成时，逐文件的 not exists 只是打包过程的中途记录，
        # 留着会让人以为"本次包可用、只缺几个文件"（LC-COLLECT-002 的语义）。
        # 只保留打包失败这一条，避免两种结论并存。
        alerts = [item for item in alerts if item["code"] == CODE_PACKAGE_FAILED]
    return alerts


def merge_collect_alerts(
    existing: object,
    fresh: list[dict[str, Any]],
    *,
    source: str,
    node_ip: str = "",
) -> list[dict[str, Any]]:
    """合并告警快照：同一（节点, source）由本次重算替换，其余保留，去重且有界。

    **必须带节点维度**：采集日志在每台节点上的路径完全相同
    （``/sf/log/today/acli/plugins/log_collect/collection_log.log``），
    早先只用 ``source`` 当替换范围，后上报的节点会把先上报节点的告警整体覆盖：

        节点 A 打包失败（LC-COLLECT-003）先到
        节点 B 只有几个文件 not exists（LC-COLLECT-002）后到
        → 快照里只剩 002，「一个包都没有」被降级成「包能用但缺几个文件」

    现场 Q2026120301306 / 20a94352 就是这样丢的 003：全库 159 个有告警的
    任务**全部只剩 1 个节点**，跨节点覆盖是系统性缺口，不是单点。
    重采时同一节点的旧告警仍需被本次重算替换（重采干净后告警自然消失）。
    """
    old = [item for item in (existing if isinstance(existing, list) else []) if isinstance(item, dict)]
    kept = [
        item
        for item in old
        if not (item.get("source") == source and str(item.get("node_ip") or "") == str(node_ip or ""))
    ]
    seen: set[tuple[object, object, object, object]] = set()
    merged: list[dict[str, Any]] = []
    for item in kept + fresh:
        key = (item.get("code"), item.get("source"), item.get("file"), str(item.get("node_ip") or ""))
        if key in seen:
            continue
        seen.add(key)
        merged.append(item)
    return _bound_alerts(merged)


# 严重度档次：越小越严重。与 primary_collect_alert 的排序必须一致，
# 否则「截断后留下的」与「首因选中的」会是两套口径。
_ALERT_SEVERITY: dict[str, int] = {CODE_PACKAGE_FAILED: 0, CODE_IO: 1}


def _bound_alerts(alerts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """有界截断，但**先保严重告警**。

    只做 ``alerts[-MAX_ALERTS:]`` 会按「到达顺序」丢头部：003（包没生成）
    先到时会被随后到达的大量 002 挤出窗口，严重性降级又回来了——
    合并对了、截断又丢，等于没修（实测 5 节点 × 7 条 002 即可挤掉 003）。
    这里按严重度稳定排序后再截断，同级保持到达顺序。
    """
    if len(alerts) <= MAX_ALERTS:
        return alerts
    ranked = sorted(alerts, key=lambda item: _ALERT_SEVERITY.get(str(item.get("code") or ""), 2))
    return ranked[:MAX_ALERTS]


def primary_collect_alert(detail: object) -> dict[str, Any] | None:
    """从 detail 里取一个最严重的告警供客户侧展示。

    严重度按「产物还能不能用」排序：包都没生成（003）> 包有坏块（001）
    > 个别文件没进去但包可用（002）。顺序写死在这里，不靠列表默认次序，
    否则同一份数据在不同入口会显示出不同的"最主要问题"。
    """
    alerts = detail.get("collect_alerts") if isinstance(detail, dict) else None
    if not isinstance(alerts, list):
        return None
    rank = {CODE_PACKAGE_FAILED: 0, CODE_IO: 1}
    ranked = sorted(
        (item for item in alerts if isinstance(item, dict) and item.get("code")),
        key=lambda item: rank.get(item.get("code"), 2),
    )
    return ranked[0] if ranked else None
