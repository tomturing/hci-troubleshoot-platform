#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""vdc-addomain-analyzer smoke tests — stdlib unittest, no pytest needed.

Run::  python3 test/test_analyze.py -v
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.abspath(os.path.join(HERE, os.pardir))
ANALYZE = os.path.join(SKILL, "scripts", "analyze.py")
SHARED = os.path.abspath(os.path.join(SKILL, os.pardir, "_shared"))
sys.path.insert(0, os.path.join(SKILL, "scripts"))
sys.path.insert(0, SHARED)

import common  # noqa: E402
import analyze  # noqa: E402
import analyzer_runner  # noqa: E402

COMMAND = 'vdc-addomain-analyzer'
FIRST_TERMINAL = 'windows'
FIRST_CTX_KEY = {
    'client_log': '终端日志',
    'tcagent_log': '终端日志',
    'rcserver_log': 'agent日志',
    'system_log': 'system_log',
    'vdc_log': 'vdc日志',
    'qemu_log': 'qemu日志',
    'rcserver_log': 'agent日志',
    'kernel_log': 'kernel_log',
}
FULL_TERMINAL_MAP = analyzer_runner.FULL_TERMINAL_MAP


def _fixture_name(kinds):
    """Pick a concrete filename matched by one of the cause's log kinds.

    Prefers a literal prefix from LOG_KIND_FILENAMES (e.g. 'tcagent*.log' ->
    'tcagent%s.log') over the blanket '*.log' glob, so fixtures exercise the
    same name-based lookup the analyzer uses in production.
    """
    for kind in kinds:
        for pat in common.LOG_KIND_FILENAMES.get(kind, ()):
            if pat == "*.log":
                continue
            for ext in ("*.log", "*.txt"):
                if pat.endswith(ext):
                    return pat.replace(ext, "%s" + ext[1:])
    return "sample_%s.log"


def _brief(r):
    return json.dumps({"id": r.get("cause_id"), "status": r.get("status"),
                       "verified": r.get("verified"),
                       "degraded_reason": r.get("degraded_reason")})


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="vdi_biz_")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def write(self, rel, text):
        path = os.path.join(self.tmp, rel)
        parent = os.path.dirname(path)
        if parent:
            os.makedirs(parent, exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)
        return path

    def ctx(self, **fields):
        path = os.path.join(self.tmp, "ctx.md")
        lines = ["# ctx"] + ["{}: {}".format(k, v) for k, v in fields.items()]
        self.write("ctx.md", "\n".join(lines) + "\n")
        return path

    def ctx_for(self, kinds, log_path):
        # 平台根字段（终端日志 / agent日志 / vdc日志 ...）必须是目录：解析器在
        # 根目录下按文件名递归查找。其余自定义字段（如 system_log）走精确路径
        # 匹配，传文件路径本身。
        fields = {}
        for kind in kinds:
            key = FIRST_CTX_KEY.get(kind)
            if not key:
                continue
            root_key = common.PLATFORM_ROOT_KEYS.get(
                common.LOG_KIND_TO_PLATFORM.get(kind))
            fields[key] = os.path.dirname(log_path) if key == root_key else log_path
        return self.ctx(**fields)

    def run_cli(self, ctx_path, terminal=FIRST_TERMINAL, cause="all"):
        proc = subprocess.run(
            [sys.executable, ANALYZE, "--context", ctx_path,
             "--terminal-type", terminal, "--cause-id", cause],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", timeout=60)
        return proc, json.loads(proc.stdout)


class TestContract(Base):
    def test_ids_unique_ordered(self):
        ids = [c["id"] for c in analyze.CAUSES]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual(ids, sorted(ids))

    def test_causes_complete(self):
        for c in analyze.CAUSES:
            self.assertTrue(c.get("patterns"), c["id"])
            self.assertTrue(c.get("log_kinds"), c["id"])

    def test_context_not_found(self):
        proc = subprocess.run(
            [sys.executable, ANALYZE, "--context", os.path.join(self.tmp, "no.md"),
             "--terminal-type", FIRST_TERMINAL],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", timeout=60)
        self.assertEqual(proc.returncode, 2)
        self.assertEqual(json.loads(proc.stdout)["degraded_reason"], "context_not_found")

    def test_unknown_terminal(self):
        proc = subprocess.run(
            [sys.executable, ANALYZE, "--context", self.ctx(),
             "--terminal-type", "definitely-not-a-terminal"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", timeout=60)
        self.assertEqual(proc.returncode, 2)
        self.assertEqual(json.loads(proc.stdout)["degraded_reason"], "unknown_terminal_type")

    def test_unsupported_terminal(self):
        if not analyze.SUPPORTED_TERMINALS:
            self.skipTest("platform-side business: no terminal dimension")
        unsupported = sorted(set(FULL_TERMINAL_MAP.values())
                             - set(analyze.SUPPORTED_TERMINALS))
        if not unsupported:
            self.skipTest("supports every canonical terminal")
        proc, out = self.run_cli(self.ctx(), terminal=unsupported[0])
        self.assertEqual(proc.returncode, 0)
        self.assertEqual(out["degraded_reason"], "unsupported_terminal")

    def test_unknown_cause(self):
        proc, out = self.run_cli(self.ctx(), cause="99")
        self.assertEqual(proc.returncode, 2)
        self.assertEqual(out["degraded_reason"], "unknown_cause_id")

    def test_missing_logs_degrade(self):
        _, out = self.run_cli(self.ctx())
        self.assertEqual(out["status"], "degraded")
        applicable = [c for c in analyze.CAUSES
                      if not c.get("platforms")
                      or FIRST_TERMINAL in c["platforms"]]
        self.assertEqual(out["total"], len(analyze.CAUSES))
        self.assertEqual(out["degraded_count"], len(applicable))
        for r in out["results"]:
            if r["degraded_reason"] == "log_not_found":
                self.assertIsNone(r["verified"])
            else:
                # Platform-restricted causes are "not applicable", verified False.
                self.assertFalse(r["verified"])


class TestDetection(Base):
    def test_every_cause_has_an_ascii_anchor(self):
        """Product logs are English; a Chinese-only pattern can never fire.

        The Chinese phrases in this catalogue describe *symptoms as the customer
        wrote them* and are only useful for matching a pasted ticket title. A
        cause that has no ASCII token at all would look reasonable in the
        catalogue and silently never match a real log line.
        """
        import re
        ascii_word = re.compile(r"[A-Za-z_][A-Za-z0-9_.\-]{2,}")
        missing = [c["id"] for c in analyze.CAUSES
                   if c.get("patterns")
                   and not any(ascii_word.search(p) for p in c["patterns"])]
        self.assertEqual(missing, [],
                         "causes with no ASCII anchor: %s" % missing)

    def test_sample_verifies(self):
        tested = 0
        for cause in analyze.CAUSES:
            sample = cause.get("sample")
            if not sample:
                continue
            with self.subTest(cause=cause["id"]):
                # Verify each sample on a terminal the cause actually applies to,
                # otherwise a platform-restricted cause is "not applicable".
                terminal = (cause["platforms"][0]
                            if cause.get("platforms") else FIRST_TERMINAL)
                fname = _fixture_name(cause["log_kinds"])
                csub = "c%s/" % cause["id"]
                log = self.write(csub + (fname % cause["id"]), sample + "\n")
                ctx_path = self.ctx_for(cause["log_kinds"], log)
                r = analyze.verify_cause(cause, common.parse_context(ctx_path),
                                         terminal, common)
                self.assertEqual(r["status"], "ok", _brief(r))
                self.assertTrue(r["verified"], "sample mismatch " + cause["id"])
                tested += 1
        if tested == 0:
            self.skipTest("no cause carries a sample")

    def test_noise_does_not_verify(self):
        log = self.write("noise.log", "plain filler line\n" * 5)
        checked = 0
        for cause in analyze.CAUSES:
            if cause.get("match") == "absence":
                # absence causes hold precisely when the pattern is *missing*,
                # so filler text matching "" is expected to verify them.
                continue
            r = analyze.verify_cause(cause, common.parse_context(
                self.ctx_for(cause["log_kinds"], log)), FIRST_TERMINAL, common)
            if r["status"] != "ok":
                continue
            with self.subTest(cause=cause["id"]):
                self.assertFalse(r["verified"], _brief(r))
                checked += 1
        if checked == 0:
            self.skipTest("no cause resolvable from a generic log")


if __name__ == "__main__":
    unittest.main()