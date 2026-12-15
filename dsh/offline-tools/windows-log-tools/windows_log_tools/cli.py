"""固定 CLI：供 DSH 受控工具调用 EVTX/ETL/ProcMon 解析器。"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
from typing import Any

from .common import clean_text
from .etl_analyze import analyze_etl
from .evtx_analyze import analyze_evtx
from .procmon_analyze import analyze_procmon

ANALYZERS = {
    "evtx": (analyze_evtx, "evtx", "python-evtx"),
    "etl": (analyze_etl, "etl", "etl-parser"),
    "procmon": (analyze_procmon, "procmon_xml", "python-stdlib-xml"),
}


def _write_report(path: Path, report: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp")
    temporary.write_text(json.dumps(report, ensure_ascii=False, sort_keys=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temporary, path)


def _parse_options(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    if len(raw) > 16_384:
        raise ValueError("options JSON is too large")
    parsed = json.loads(raw)
    if not isinstance(parsed, dict):
        raise ValueError("options must be a JSON object")
    return parsed


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="windows_log_tools")
    parser.add_argument("kind", choices=sorted(ANALYZERS))
    parser.add_argument("--input", required=True, dest="input_path")
    parser.add_argument("--output", required=True, dest="output_path")
    parser.add_argument("--options", default="{}")
    args = parser.parse_args(argv)

    analyzer, format_name, parser_name = ANALYZERS[args.kind]
    output = Path(args.output_path)
    try:
        options = _parse_options(args.options)
        report = analyzer(args.input_path, options)
    except Exception as exc:
        report = {
            "schema_version": 1,
            "format": format_name,
            "parser": {"name": parser_name, "version": "unknown"},
            "status": "parser_failed",
            "summary": {},
            "coverage": {"parse_errors": 1, "deadline_reached": False},
            "limitations": [f"{type(exc).__name__}: {clean_text(exc, 600)}"],
            "error": clean_text(str(exc), 800),
            "facts": [],
        }
    try:
        _write_report(output, report)
    except Exception as exc:
        print(f"failed to write report: {type(exc).__name__}: {clean_text(exc, 400)}", flush=True)
        return 3
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
