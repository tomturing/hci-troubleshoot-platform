"""回归：清单快照的写入不得被「质量结论」的门槛挡住。

现场（2026-11-24 staging，5 条任务）：
``put_artifact_manifest`` 把清单快照与质量结论塞进同一条 jsonb 更新，再用

    WHERE detail ->> 'artifact_quality' IS DISTINCT FROM 'ok' OR :quality = 'ok'

整体挡住。质量一旦被判过 ok，后续上报的清单快照就连带丢失——而清单事实
其实已经写进 ``log_collect_artifact_manifest``。客户面板只拿任务行，
读不到 ``detail.artifact_manifest`` 就把 S7 判成「未知」，即使证据早已到达。

契约：快照无条件写；质量保留「已 ok 不被更差结论覆盖」的语义。
"""

from __future__ import annotations

import inspect

from app.services.log_collect_evidence_service import persist_artifact_manifest


def _update_sql() -> str:
    """取出清单落库函数里那条任务行更新的 SQL（含 WHERE），并剥掉 SQL 注释。

    写入路径已从证据路由搬到服务层（bridge 与 5888 两个来源共用同一条语句），
    断言语义不变：快照无条件写、质量仍受 CASE 保护。
    """
    source = inspect.getsource(persist_artifact_manifest)
    start = source.index("UPDATE log_collect_task")
    end = source.index('"""', start)
    sql = source[start:end]
    kept = [line for line in sql.splitlines() if not line.strip().startswith("--")]
    return "\n".join(kept)


def test_manifest_snapshot_is_written_without_quality_gate() -> None:
    sql = _update_sql()
    body, sep, where = sql.partition("WHERE task_id = :task_id")
    assert sep, "SQL 结构变了，本用例需要跟着改"

    # 1) 快照必须在 SET 主体里，且不依赖任何条件
    assert "'artifact_manifest', CAST(:manifest_snapshot AS jsonb)" in body
    # 2) WHERE 里不允许再出现质量判断——这正是当年吞掉快照的那道门
    assert "artifact_quality" not in where, "清单快照不得被质量门槛挡住"


def test_quality_still_protected_by_case_branch() -> None:
    body = _update_sql().partition("WHERE task_id = :task_id")[0]
    case_start = body.index("CASE")
    case_end = body.index("END")
    snapshot_at = body.index("'artifact_manifest'")
    quality_at = body.index("'artifact_quality'")

    # 快照写在 CASE 之前 = 无条件；质量写在 CASE 内 = 仍受保护
    assert snapshot_at < case_start < quality_at < case_end


def test_lcam_source_check_covers_all_source_literals() -> None:
    """`ck_lcam_source` 必须覆盖 ``Source`` 里的每一个取值。

    为什么要有这条：2026-11-30 新增 ``log_server`` 来源时漏改约束，staging 上
    `persist_artifact_manifest()` 每单都撞 CheckViolationError，补偿扫描 242 条
    全部失败，日志里只剩一句 IntegrityError。单元测试替身不走真实约束，
    所以必须在 schema 文本上做一致性断言。
    """
    from pathlib import Path

    from app.schemas.log_collect_evidence import Quality, Source

    root = Path(__file__).resolve().parents[4]
    schema = (root / "database" / "desired_schema.sql").read_text(encoding="utf-8")
    line = next(
        (text for text in schema.splitlines() if "ck_lcam_source" in text),
        "",
    )
    assert line, "desired_schema.sql 缺少 ck_lcam_source 约束"

    allowed = set(Source.__args__)  # type: ignore[attr-defined]
    missing = sorted(value for value in allowed if f"'{value}'" not in line)
    assert not missing, f"ck_lcam_source 未包含来源 {missing}：{line.strip()}"

    quality_line = next(
        (text for text in schema.splitlines() if "ck_lcam_quality" in text),
        "",
    )
    assert quality_line, "desired_schema.sql 缺少 ck_lcam_quality 约束"
    # 缺台会派生 ``incomplete``，2026-11-30 漏加时同样整批落库失败。
    quality_allowed = set(Quality.__args__)  # type: ignore[attr-defined]
    quality_missing = sorted(
        value for value in quality_allowed if f"'{value}'" not in quality_line
    )
    assert not quality_missing, (
        f"ck_lcam_quality 未包含质量 {quality_missing}：{quality_line.strip()}"
    )
