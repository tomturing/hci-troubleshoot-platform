"""让 ticket-sync 的单测在仓库根环境里也能 import `app`。

`tools/ticket-sync` 是独立 uv 项目，README 约定的跑法是：

    cd tools/ticket-sync && PYTHONPATH=. uv run --frozen pytest -o addopts="" ...

但 CI 的 PR 快速路径是按"目标目录"直接跑 pytest 的（不带 cwd/PYTHONPATH 定制），
缺这个 conftest 时收集阶段会全部报 `ModuleNotFoundError: No module named 'app'`，
表现为这套 239 例测试在 CI 里永远是 0 例（跳过而不是失败，等于静默漏测）。

只把本项目的根目录加进 sys.path，不引入根仓库其它路径，避免与后端服务的
顶层包 `app` 互相遮蔽。
"""

from __future__ import annotations

import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))
