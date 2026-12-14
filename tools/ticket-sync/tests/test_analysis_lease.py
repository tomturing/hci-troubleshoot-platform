"""在途分析租约到期前保护 HCI 本地副本。"""

from __future__ import annotations

import shutil
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.maintenance import cleanup_expired, write_sync_meta
from app.store import Store


class AnalysisLeaseTest(unittest.TestCase):
    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="ticket-analysis-lease-"))
        self.store = Store(self.root / ".ticket-sync.db")
        self.now = datetime.now(timezone.utc)
        self.ticket = self.root / "Q2026010100001"
        hci = self.ticket / "hci"
        hci.mkdir(parents=True)
        (hci / "log_list.json").write_text("{}", encoding="utf-8")
        write_sync_meta(self.ticket, completedAt=(self.now - timedelta(days=10)).timestamp())

    def tearDown(self) -> None:
        self.store.close()
        shutil.rmtree(self.root, ignore_errors=True)

    def test_active_lease_protects_then_expiry_allows_cleanup(self) -> None:
        self.store.renew_analysis_lease(self.ticket.name, "session-1", self.now.timestamp() + 7200)
        active = self.store.active_analysis_tickets(self.now.timestamp())
        self.assertEqual(active, {self.ticket.name})
        self.assertEqual(cleanup_expired(self.root, self.now, 3, active), 0)
        self.assertTrue((self.ticket / "hci").is_dir())

        expired = self.store.active_analysis_tickets(self.now.timestamp() + 7201)
        self.assertEqual(expired, set())
        self.assertEqual(cleanup_expired(self.root, self.now + timedelta(hours=3), 3, expired), 1)
        self.assertFalse((self.ticket / "hci").exists())
