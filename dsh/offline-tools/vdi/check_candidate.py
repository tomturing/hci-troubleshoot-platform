#!/usr/bin/env python3
"""在已限定的单个日志文件上运行可信 VDI 候选判据。"""

import argparse
import json
import runpy
from pathlib import Path


SKILLS = {
    "vdc-addomain-analyzer",
    "vdc-admin-analyzer",
    "vdc-authproxy-analyzer",
    "vdc-cluster-analyzer",
    "vdi-pc-analyzer",
    "vdi-vdesk-diskmap-analyzer",
    "vdi-win-boot-repair",
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--skill", required=True, choices=sorted(SKILLS))
    parser.add_argument("--source", required=True)
    parser.add_argument("--terminal", required=True)
    args = parser.parse_args()

    script = Path(__file__).parent / "skills" / args.skill / "scripts" / "analyze.py"
    module = runpy.run_path(str(script))
    causes = module["CAUSES"]
    runner = module["analyzer_runner"]
    common = module["common"]
    context = {kind: args.source for cause in causes for kind in cause.get("log_kinds", [])}
    results = [runner.verify_cause(cause, context, args.terminal, common) for cause in causes]
    print(json.dumps({
        "skill": args.skill,
        "terminal": args.terminal,
        "status": "candidate_only",
        "results": [
            {
                "cause_id": result.get("cause_id"),
                "status": result.get("status"),
                "verified": result.get("verified"),
                "evidence": result.get("evidence", []),
                "degraded_reason": result.get("degraded_reason"),
            }
            for result in results
            if result.get("verified") is True or result.get("status") == "degraded"
        ][:30],
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
