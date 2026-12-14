#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""vdi-win-boot-repair smoke tests — stdlib unittest, no pytest needed.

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

COMMAND = 'vdi-win-boot-repair'
FIRST_TERMINAL = 'windows'
FIRST_CTX_KEY = {
    'guest_log': 'guest_log',
    'platform_log': 'platform_log',
}
FULL_TERMINAL_MAP = analyzer_runner.FULL_TERMINAL_MAP


def _brief(r):
    return json.dumps({"id": r.get("cause_id"), "status": r.get("status"),
                       "verified": r.get("verified"),
                       "degraded_reason": r.get("degraded_reason")})


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="vdi_boot_")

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
        fields = {}
        for kind in kinds:
            key = FIRST_CTX_KEY.get(kind)
            if key:
                fields[key] = log_path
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
            self.assertTrue(c.get("recommendation"), c["id"])

    def test_recommendations_lead_with_pe_tool(self):
        """AUtoFix.bat is the primary remediation, so every recommendation must
        state up-front either the menu to use or that the tool does not apply."""
        no_tool = []
        for c in analyze.CAUSES:
            rec = c["recommendation"]
            if "AUtoFix" not in rec:
                no_tool.append(c["id"])
        self.assertEqual(no_tool, [],
                         "recommendations must name AUtoFix (menu or 'not applicable'): %s"
                         % no_tool)

    def test_pe_tool_reference_exists(self):
        ref = os.path.join(SKILL, "references", "autofix-pe-tool.md")
        self.assertTrue(os.path.isfile(ref))
        with open(ref, encoding="utf-8") as fh:
            text = fh.read()
        # Every menu item referenced by the recommendations must be documented.
        for menu in ("[6]", "[7]", "[8]", "[9]", "[A]", "[B]", "[C]", "[D]",
                     "[E]", "[F]", "[G]", "[H]", "[I]", "[J]", "[K]", "[L]",
                     "[O]", "[P]", "[Q]"):
            self.assertIn(menu, text, "menu %s missing from PE tool doc" % menu)

    def test_cause_count_matches_catalog(self):
        catalog = os.path.join(SKILL, "references",
                               "vdi-win-boot-repair-cause-catalog.md")
        with open(catalog, encoding="utf-8") as fh:
            text = fh.read()
        for c in analyze.CAUSES:
            self.assertIn("### {}".format(c["id"]), text,
                          "cause %s missing from catalog" % c["id"])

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
        unsupported = sorted(set(FULL_TERMINAL_MAP.values())
                             - set(analyze.SUPPORTED_TERMINALS))
        if not unsupported:
            self.skipTest("supports every canonical terminal")
        proc, out = self.run_cli(self.ctx(), terminal=unsupported[0])
        self.assertEqual(proc.returncode, 0)
        self.assertEqual(out["degraded_reason"], "unsupported_terminal")

    def test_output_is_strict_utf8(self):
        """stdout must be UTF-8 regardless of the host code page.

        The JSON carries Chinese recommendations; on a GBK host the default
        ``print`` would emit GBK bytes and any UTF-8-decoding consumer would
        fail. Decode without ``errors=`` so a regression raises here.
        """
        log = self.write("u.log", "0x7b INACCESSIBLE_BOOT_DEVICE\n")
        ctx_path = self.ctx(guest_log=log)
        proc = subprocess.run(
            [sys.executable, ANALYZE, "--context", ctx_path,
             "--terminal-type", FIRST_TERMINAL, "--cause-id", "08"],
            capture_output=True, timeout=60)  # bytes, not text
        self.assertEqual(proc.returncode, 0, proc.stderr)
        decoded = proc.stdout.decode("utf-8")  # strict
        out = json.loads(decoded)
        self.assertEqual(out["results"][0]["verified"], True)
        self.assertIn("AUtoFix", out["results"][0]["recommendation"])

    def test_unknown_cause(self):
        proc, out = self.run_cli(self.ctx(), cause="99")
        self.assertEqual(proc.returncode, 2)
        self.assertEqual(out["degraded_reason"], "unknown_cause_id")

    def test_missing_logs_degrade(self):
        _, out = self.run_cli(self.ctx())
        self.assertEqual(out["status"], "degraded")
        self.assertEqual(out["total"], len(analyze.CAUSES))
        self.assertEqual(out["degraded_count"], len(analyze.CAUSES))
        for r in out["results"]:
            self.assertEqual(r["degraded_reason"], "log_not_found")
            self.assertIsNone(r["verified"])

    def test_empty_package_degrades_not_excludes(self):
        """A hollow guest package must degrade, never report 'checked, absent'.

        The runner counts a path as present by ``os.path.exists``; a recorded
        directory with zero log files inside would otherwise mark every guest
        cause ``ok / verified=false`` despite reading nothing.
        """
        empty = os.path.join(self.tmp, "empty_pkg")
        os.makedirs(os.path.join(empty, "Sfp2v"))
        ctx_path = self.ctx(guest_log=empty)
        _, out = self.run_cli(ctx_path)
        self.assertEqual(out["status"], "degraded")
        self.assertEqual(out["degraded_count"], len(analyze.CAUSES))
        for r in out["results"]:
            self.assertEqual(r["degraded_reason"], "log_not_found")
            self.assertIsNone(r["verified"])

    def test_empty_package_does_not_hide_real_siblings(self):
        """One hollow root must not mask another root that does have files."""
        empty = os.path.join(self.tmp, "hollow")
        os.makedirs(empty)
        full = os.path.join(self.tmp, "real")
        os.makedirs(os.path.join(full, "Sfp2v"))
        with open(os.path.join(full, "Sfp2v", "a.log"), "w",
                  encoding="utf-8") as fh:
            fh.write("C0000034 applying updates\n")
        # ``guest_log`` (hollow) and ``guest_log_dir`` (real) are both accepted
        # keys for the same kind, so both roots get resolved together.
        ctx_path = self.ctx(guest_log=empty, guest_log_dir=full)
        cause = next(c for c in analyze.CAUSES if c["id"] == "06")
        r = analyze.verify_cause(cause, common.parse_context(ctx_path),
                                 FIRST_TERMINAL, common)
        self.assertEqual(r["status"], "ok", _brief(r))
        self.assertTrue(r["verified"], _brief(r))

    def test_directory_root_is_walked(self):
        """Evidence may be a whole collected package, not one named file."""
        root = os.path.join(self.tmp, "guest_pkg")
        nested = os.path.join(root, "Windows-Logs")
        os.makedirs(nested)
        with open(os.path.join(nested, "System.txt"), "w", encoding="utf-8") as fh:
            fh.write("INACCESSIBLE_BOOT_DEVICE 0x7b\n")
        ctx_path = self.ctx(guest_log=root)
        r = analyze.verify_cause(
            next(c for c in analyze.CAUSES if c["id"] == "08"),
            common.parse_context(ctx_path), FIRST_TERMINAL, common)
        self.assertEqual(r["status"], "ok", _brief(r))
        self.assertTrue(r["verified"])


class TestDetection(Base):
    def test_every_cause_has_an_ascii_anchor(self):
        """Product logs are English; a Chinese-only pattern can never fire."""
        import re
        ascii_word = re.compile(r"[A-Za-z_][A-Za-z0-9_.\-]{2,}")
        missing = [c["id"] for c in analyze.CAUSES
                   if c.get("patterns")
                   and not any(ascii_word.search(p) for p in c["patterns"])]
        self.assertEqual(missing, [],
                         "causes with no ASCII anchor: %s" % missing)

    def test_patterns_compile(self):
        import re
        for c in analyze.CAUSES:
            for p in c.get("patterns") or []:
                re.compile(p, re.IGNORECASE)
            for p in (c.get("absent_patterns") or []) + \
                     (c.get("require_patterns") or []) + \
                     (c.get("forbid_patterns") or []):
                re.compile(p, re.IGNORECASE)

    def test_sample_verifies(self):
        tested = 0
        for cause in analyze.CAUSES:
            sample = cause.get("sample")
            if not sample:
                continue
            with self.subTest(cause=cause["id"]):
                terminal = (cause["platforms"][0]
                            if cause.get("platforms") else FIRST_TERMINAL)
                log = self.write("sample_%s.log" % cause["id"], sample + "\n")
                ctx_path = self.ctx_for(cause["log_kinds"], log)
                r = analyze.verify_cause(cause, common.parse_context(ctx_path),
                                         terminal, common)
                self.assertEqual(r["status"], "ok", _brief(r))
                self.assertTrue(r["verified"], "sample mismatch " + cause["id"])
                tested += 1
        self.assertEqual(tested, len(analyze.CAUSES),
                         "every cause must carry a verifying sample")

    def test_noise_does_not_verify(self):
        log = self.write("noise.log", "plain filler line\n" * 5)
        checked = 0
        for cause in analyze.CAUSES:
            if cause.get("match") == "absence":
                continue
            r = analyze.verify_cause(cause, common.parse_context(
                self.ctx_for(cause["log_kinds"], log)), FIRST_TERMINAL, common)
            if r["status"] != "ok":
                continue
            with self.subTest(cause=cause["id"]):
                self.assertFalse(r["verified"], _brief(r))
                checked += 1
        self.assertEqual(checked, len(analyze.CAUSES))

    def test_benign_logs_do_not_confirm_cause(self):
        """A single benign marker must not be promoted to a root cause.

        These lines appear in *healthy* systems; each once made a cause fire
        because the pattern matched one broad anchor. They are now guarded by
        ``require_patterns`` / failure-scoped patterns, so none may verify.
        """
        benign = {
            'kernel-power sleep': 'Kernel-Power: The system is entering sleep.',
            'io error retried': 'storport: io error on device 0 retry ok',
            'winlogon waits': 'Winlogon: Waiting for remote desktop services to start',
            'app install fail': 'AppLoader: update install fail, rolled back app only',
            'report debug off': 'GuestAgent: report debug off, verbose logging disabled',
            'optional svc gone': 'VSS: services not found for optional provider, skipped',
            'vdi driver loaded': 'PsvFilt.sys loaded successfully as part of VDI agent',
            'kb installed': 'Servicing: Successfully installed KB5062553, no reboot pending',
        }
        for name, line in benign.items():
            log = self.write("benign.log", line + "\n")
            ctx_path = self.ctx(guest_log=log, platform_log=log)
            for cause in analyze.CAUSES:
                r = analyze.verify_cause(cause, common.parse_context(ctx_path),
                                         FIRST_TERMINAL, common)
                if r["status"] != "ok":
                    continue
                with self.subTest(case=name, cause=cause["id"]):
                    self.assertFalse(r["verified"],
                                     "%s wrongly confirmed by: %s" % (cause["id"], line))

    def test_guarded_causes_still_fire_on_real_failure(self):
        """Tightening must not silence the real fault each guard protects."""
        real = {
            '09': 'services AHDRDriver missing, enum corrupt, boot fail 0x7b',
            '14': 'unexpected shutdown event id 41 during update, boot corrupt bcd fail',
            '20': ('stuck at applying user settings, '
                   'user profile service failed to start, timeout'),
            '23': 'windows setup install stuck at windows logo, iso incompatible',
            '24': 'minidump missing not found, no log collected, unable to analyze',
            '10': 'safe mode ok but normal mode 蓝屏, cdpdisk.sys fail 蓝屏',
        }
        for cid, line in real.items():
            log = self.write("real_%s.log" % cid, line + "\n")
            cause = next(c for c in analyze.CAUSES if c["id"] == cid)
            # Feed the log as every kind the cause depends on (23 lives on
            # platform_log, the rest on guest_log).
            ctx_path = self.ctx_for(cause["log_kinds"], log)
            r = analyze.verify_cause(cause, common.parse_context(ctx_path),
                                     FIRST_TERMINAL, common)
            self.assertEqual(r["status"], "ok", _brief(r))
            self.assertTrue(r["verified"], "cause %s silenced: %s" % (cid, line))

    def test_0x7b_evidenced_by_console_when_no_guest_log(self):
        """0x7B leaves no guest log; the console screen is the only evidence.

        The kernel BSODs while initialising the boot storage stack, so EventLog
        never starts, the dump cannot be written, and the in-guest collector
        cannot run. If the parser ignored the operator's console description,
        a real 0x7B case would degrade forever and cause 08 could never fire.
        """
        ctx_path = self.ctx(
            terminal_type='windows虚拟机',
            **{'问题描述': '开机出Windows Logo后蓝屏,错误码 0x7B '
                          'INACCESSIBLE_BOOT_DEVICE,自动重启循环',
               '控制台现象': '蓝屏界面可见 0x7B'},
        )
        cause = next(c for c in analyze.CAUSES if c["id"] == "08")
        r = analyze.verify_cause(cause, common.parse_context(ctx_path),
                                 FIRST_TERMINAL, common)
        self.assertEqual(r["status"], "ok", _brief(r))
        self.assertTrue(r["verified"], _brief(r))

    def test_no_log_and_no_symptom_still_degrades(self):
        """Without any evidence we must not manufacture a conclusion."""
        ctx_path = self.ctx(terminal_type='windows虚拟机')
        cause = next(c for c in analyze.CAUSES if c["id"] == "08")
        r = analyze.verify_cause(cause, common.parse_context(ctx_path),
                                 FIRST_TERMINAL, common)
        self.assertEqual(r["status"], "degraded", _brief(r))
        self.assertIsNone(r["verified"])

    def test_0x7b_from_raid_still_excluded_on_console_only(self):
        """A RAID/memory 0x7B reported only on the console is still ruled out."""
        ctx_path = self.ctx(
            terminal_type='windows虚拟机',
            **{'问题描述': '开机蓝屏 0x7B INACCESSIBLE_BOOT_DEVICE, '
                          'megaraid 阵列卡 fail, 磁盘阵列离线'},
        )
        cause = next(c for c in analyze.CAUSES if c["id"] == "08")
        r = analyze.verify_cause(cause, common.parse_context(ctx_path),
                                 FIRST_TERMINAL, common)
        self.assertEqual(r["status"], "ok", _brief(r))
        self.assertFalse(r["verified"], _brief(r))

    def test_0x7b_excluded_by_raid_or_memory_marker(self):
        """A RAID/memory marker rules cause 08 out instead of confirming it."""
        cause = next(c for c in analyze.CAUSES if c["id"] == "08")
        log = self.write("raid.log",
                         "INACCESSIBLE_BOOT_DEVICE 0x7b\n"
                         "megaraid 阵列卡 fail during boot\n")
        r = analyze.verify_cause(cause, common.parse_context(
            self.ctx_for(cause["log_kinds"], log)), FIRST_TERMINAL, common)
        self.assertEqual(r["status"], "ok", _brief(r))
        self.assertFalse(r["verified"], _brief(r))


if __name__ == "__main__":
    unittest.main()
