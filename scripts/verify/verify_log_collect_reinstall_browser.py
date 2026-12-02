"""真浏览器验收：重装后「重新安装」入口收敛（Q2026120100077 第三轮）。

用户现场提出的两个问题：
  1. 重装成功后，红卡上的「重新安装」按钮还在（插件其实已全部落盘，再点会全集群清空重发）；
  2. 平台没登记任何插件期望态时，页面仍显示「期望 0 个」的空转回执。

本脚本只覆盖能在浏览器里稳定复现的第一点：同一条 LC-INSTALL-010 诊断渲染两次，
唯一差异是 `reinstallApplied`。断言：
  - 未重装卡：仍有可点的「重新安装」；
  - 已重装卡：没有该按钮，但有「完成过一次强制重装」说明；
  - 已重装卡：诊断结论与「如何检查 / 如何处理」照旧展示（不能靠隐藏整卡来"消除"按钮）。

第 2 点（空转回执）与降级提示需要真实 SSH 会话才能进入面板，改由组件单测覆盖
（`LogCollectPanel.spec.ts` 断言 `.lc-acli-plugin` 与 `.lc-reinstall-warn` 的真实 DOM）。
"""

from __future__ import annotations

import os
import subprocess
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
CUSTOMER = ROOT / "frontend" / "customer"
PORT = 5213
BASE = f"http://127.0.0.1:{PORT}/verify/index.html?scenario=reinstall-applied"


def main() -> int:
    env = os.environ.copy()
    env.update({"NO_COLOR": "1", "FORCE_COLOR": "0"})
    vite = subprocess.Popen(
        ["pnpm", "exec", "vite", "--host", "127.0.0.1", "--port", str(PORT), "--strictPort"],
        cwd=CUSTOMER,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        for _ in range(60):
            try:
                urllib.request.urlopen(BASE, timeout=1).read()
                break
            except Exception:
                time.sleep(0.5)
        else:
            raise RuntimeError("vite did not become ready")

        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page(viewport={"width": 1400, "height": 1600})
            page.goto(BASE, wait_until="networkidle")
            page.wait_for_selector('[data-testid="reinstall-section"]')

            pending = page.locator('[data-testid="reinstall-pending"]')
            applied = page.locator('[data-testid="reinstall-applied"]')

            # 1) 未重装：入口必须还在，否则用户失去唯一修复入口
            pending_buttons = [b.inner_text() for b in pending.locator("button").all()]
            assert any("重新安装" in text for text in pending_buttons), (
                f"未重装卡缺「重新安装」入口: {pending_buttons}"
            )

            # 2) 已重装：入口必须收起（插件已落盘，再点是全集群清空重发）
            applied_buttons = [b.inner_text() for b in applied.locator("button").all()]
            assert not any("重新安装" in text for text in applied_buttons), (
                f"已重装卡仍给出「重新安装」入口: {applied_buttons}"
            )

            # 3) 收起按钮必须给解释，否则用户以为功能丢了 / 修复没生效
            done = applied.locator(".lc-reinstall-done")
            assert done.count() == 1, "已重装卡缺「已处理」说明"
            done_text = done.inner_text()
            assert "完成过一次强制重装" in done_text, f"说明文案不符: {done_text}"
            assert "重新收集" in done_text, f"说明未给出下一步: {done_text}"

            # 4) 诊断本身是历史事实，不能被"消除按钮"顺带抹掉
            applied_text = applied.inner_text()
            assert "LC-INSTALL-010" in applied_text, "已重装卡丢了错误码"
            assert "如何检查" in applied_text and "如何处理" in applied_text, "已重装卡丢了客户三问"

            # 5) 011（插件目录空间不足）必须有同一个人工可点的修复入口：
            #    诊断建议"清理后重新安装"，却点不到按钮，等于把用户推回现场手工处理。
            disk_low = page.locator('[data-testid="reinstall-011"]')
            disk_low_text = disk_low.inner_text()
            assert "LC-INSTALL-011" in disk_low_text, "011 卡缺错误码"
            assert "空间不足" in disk_low_text, "011 卡缺少空间不足的事实"
            disk_low_buttons = [b.inner_text() for b in disk_low.locator("button").all()]
            assert any("重新安装" in text for text in disk_low_buttons), (
                f"011 卡缺「重新安装」入口: {disk_low_buttons}"
            )

            browser.close()
        print("重装入口收敛浏览器验收：全部通过")
        return 0
    finally:
        vite.terminate()
        try:
            vite.wait(timeout=5)
        except subprocess.TimeoutExpired:
            vite.kill()


if __name__ == "__main__":
    raise SystemExit(main())