"""`/healthz` 的 build 标记：轮换脚本判断"worker 是否加载了本次代码"的唯一判据。

2026-11-30 部署事故：`roll_workers.py` 拿 `/upload_progress`（早已存在）当探针，
4 个 worker 全是旧代码却 20/20 "命中"，脚本宣布成功；实际新端点仍 20/20 404。
"""

from __future__ import annotations

import os


def test_healthz_reports_build_of_app_file(log_server_env: dict) -> None:
    """build 必须等于 app.py 的 mtime，且在进程内稳定。"""
    body = log_server_env["client"].get("/healthz").get_json()
    assert body["status"] == "ok"
    assert body["writable"] is True

    app_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "..", "app.py"
    )
    expected = str(int(os.path.getmtime(app_path)))
    assert body["build"] == expected

    # 同一个进程内两次探测必须一致（build 在 import 时固定，不随请求变化）
    again = log_server_env["client"].get("/healthz").get_json()
    assert again["build"] == body["build"]
