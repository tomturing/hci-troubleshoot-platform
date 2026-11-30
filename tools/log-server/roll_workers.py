"""零提权让 5888 新代码生效：触发 gunicorn ``max_requests`` 自然轮换并验收。

用法（scp 到 192.168.0.2:/tmp 后）：

    /acli/.venv/bin/python /tmp/roll_workers.py

为什么需要它：5888 以 root 跑 gunicorn（``kill -HUP`` / ``systemctl restart``
都要提权），但 ``gunicorn_config.py`` 有 ``max_requests=1000`` 且**没有**
``preload_app``——worker 每处理约 1000 个请求就被 master 换掉并重新
import ``app.py``。因此连续打免鉴权的轻量 ``/healthz`` 就能让 4 个 worker
全部加载新代码，零监听中断、零提权、零在途请求打断。2026-11-09 已用同
一机制在生产验证过。

对抗性约束：
- 只在 preflight 已给出 ``allowed=true`` 之后运行；
- 验收判据是 ``/healthz`` 回报的 ``build``（= app.py 的 mtime）：20 次独立连接
  必须 20/20 都等于磁盘上这份文件的 build，才算全部 worker 已换；
- 另外仍用端点探针兜底（``PROBE_PATH``），确认新功能真的在，但**不拿它当主判据**
  ——2026-11-30 部署时探针用的端点早已存在，旧 worker 也能 20/20 "命中"，
  脚本因此误报成功，而新端点实际仍 20/20 返回 404；
- 有请求上限与超时，失败时明确报错，绝不静默宣布成功。
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime

BASE = "http://127.0.0.1:5888"
PROBE_PATH = "/upload_progress?filename=Q2026111099999.zip"
APP_PATH = "/acli/app.py"
MAX_ROUNDS = 6000
CHECK_EVERY = 200
HIT_TARGET = 20
TIMEOUT_SEC = 8


def fetch(path: str, headers: dict[str, str] | None = None) -> tuple[int, str]:
    request = urllib.request.Request(BASE + path, headers=headers or {})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SEC) as response:
            return response.status, response.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode("utf-8", "replace")
    except Exception as exc:
        return -1, str(exc)


def expected_build() -> str | None:
    """磁盘上这份代码的 build 标记（= app.py 的 mtime），与 /healthz 同源同算法。"""
    try:
        return str(int(os.stat(APP_PATH).st_mtime))
    except OSError:
        return None


def build_hits(expected: str) -> tuple[int, list[str]]:
    """20 次独立连接，统计有多少个 worker 已经在跑这份代码。

    为什么用 build 而不是"探一个本次新增的端点"：2026-11-30 部署时探针用的是
    ``/upload_progress``（早已存在），4 个 worker 全是旧代码却 20/20 "命中"，
    脚本据此宣布成功；实际新端点仍 20/20 返回 404。
    """
    hits = 0
    seen: list[str] = []
    for _ in range(HIT_TARGET):
        code, body = fetch("/healthz")
        if code != 200:
            seen.append(f"http:{code}")
            continue
        try:
            build = str(json.loads(body).get("build") or "")
        except (ValueError, AttributeError):
            build = ""
        seen.append(build or "none")
        if build == expected:
            hits += 1
    return hits, seen


def local_token() -> str:
    """首页内联了上传 token；只在本机读取，绝不把值打印进日志或输出。

    实际形态是 ``<meta name="upload-token" content="...">``，不是 JS 变量，
    按变量名去匹配会静默拿不到值，导致所有探测都 401。
    """
    _, html = fetch("/")
    match = re.search(r'<meta name="upload-token" content="([^"]+)"', html)
    if not match or len(match.group(1)) < 16:
        raise SystemExit("首页未内联有效的本机 token，终止")
    return match.group(1)


def probe_hits(headers: dict[str, str]) -> int:
    """20 次独立连接：旧 worker 返回 404，新 worker 返回 200 found=false。"""
    hits = 0
    for _ in range(HIT_TARGET):
        code, body = fetch(PROBE_PATH, headers)
        if code == 200 and '"found"' in body:
            hits += 1
    return hits


def main() -> int:
    started = time.monotonic()
    expected = expected_build()
    if not expected:
        raise SystemExit(f"读不到 {APP_PATH} 的 mtime，无法确定目标 build，终止")

    headers = {"Authorization": f"Bearer {local_token()}"}
    before, seen_before = build_hits(expected)
    hits = before
    rounds = 0
    for rounds in range(1, MAX_ROUNDS + 1):
        code, _ = fetch("/healthz")
        if code != 200:
            print(f"healthz 异常 status={code}，停止轮换", file=sys.stderr)
            break
        if rounds % CHECK_EVERY == 0:
            hits, seen = build_hits(expected)
            if hits == HIT_TARGET:
                break
    else:
        hits, seen = build_hits(expected)

    # 端点兜底校验：build 只证明"代码换了"，再用本次要验的端点确认功能真的在。
    probe_ok = probe_hits(headers)
    report = {
        "checked_at": datetime.now().astimezone().isoformat(),
        "trace_id": f"roll-5888-{uuid.uuid4().hex[:12]}",
        "expected_build": expected,
        "builds_seen_before": sorted(set(seen_before)),
        "healthz_rounds": rounds,
        "build_hits_before": before,
        "build_hits_after": hits,
        "probe_path": PROBE_PATH,
        "probe_hits": probe_ok,
        "hit_target": HIT_TARGET,
        "elapsed_sec": round(time.monotonic() - started, 1),
        "all_workers_reloaded": hits == HIT_TARGET and probe_ok == HIT_TARGET,
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))
    print(
        "\n结论："
        + (
            "4 个 worker 均已加载本次代码"
            if report["all_workers_reloaded"]
            else "仍有 worker 跑旧代码（或端点未生效），需人工介入"
        )
    )
    return 0 if report["all_workers_reloaded"] else 1


if __name__ == "__main__":
    sys.exit(main())
