"""镜像构建期校验并安装 Windows 日志解析器依赖。"""

from __future__ import annotations

import hashlib
import json
import pathlib


def main() -> None:
    root = pathlib.Path(__file__).resolve().parent.parent
    lock = json.loads((root / "tools.lock.json").read_text(encoding="utf-8"))
    if len(lock) != 4:
        raise ValueError(f"Unexpected locked wheel count: {len(lock)}")
    for item in lock:
        path = root / "vendor" / item["name"]
        if not path.is_file():
            raise FileNotFoundError(path)
        actual = hashlib.sha256(path.read_bytes()).hexdigest()
        if actual != item["sha256"]:
            raise ValueError(f"SHA mismatch for {path.name}: {actual}")
        print(f"verified {path.name} {actual}")


if __name__ == "__main__":
    main()
