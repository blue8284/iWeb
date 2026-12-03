"""Unit tests for family-finance normalization, reconciliation, and atomic snapshot writes."""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from datetime import datetime

from pipeline.normalizer import VN_TZ, build_snapshot, write_snapshot_atomic


FIXTURE_PATH = os.path.join(os.path.dirname(__file__), "..", "fixtures", "sample_workbook.json")


class NormalizerTest(unittest.TestCase):
    def setUp(self) -> None:
        with open(FIXTURE_PATH, "r", encoding="utf-8") as fh:
            self.sheets = json.load(fh)
        self.now = datetime(2026, 12, 3, 21, 0, tzinfo=VN_TZ)
        self.cfg = {
            "account_aliases": {
                "1111": "Thẻ A",
                "2222": "Thẻ B",
                "3333": "Thẻ Debit",
                "4444": "Tài khoản chính",
            },
            "card_due_days": {"1111": 5, "2222": 15},
            "apartment_due_day": 10,
            "budgets": {
                "default": {"Siêu thị & Mart": 1000000, "Ăn uống": 800000},
                "2026-12": {"Siêu thị & Mart": 1000000, "Ăn uống": 800000},
            },
        }

    def test_october_normalization_dedup_and_exclusions(self) -> None:
        snap = build_snapshot(self.sheets, config=self.cfg, now_dt=self.now)
        oct_data = snap["months"]["2026-10"]

        # Exact duplicate msg-c2 merged once; conflicting msg-c-conflict excluded into needs_review;
        # Hủy (msg-c3) excluded; card payment (msg-c4) excluded; internal transfer (msg-d1) excluded;
        # reimbursable (msg-d3) tracked separately; Phí quản lý (1.4M) + Mart (500k) + Food (300k) + conflict (200k? wait: first msg-c-conflict is in seen, second is conflict).
        self.assertEqual(snap["stats"]["duplicates_merged"], 1)
        self.assertEqual(snap["stats"]["excluded_counts"]["cancelled_or_failed"], 1)
        self.assertEqual(oct_data["internal_transfer_vnd"], 2000000)
        self.assertEqual(oct_data["card_payment_vnd"], 800000)
        self.assertEqual(oct_data["reimbursable_vnd"], 450000)
        # Both conflicting msg-c-conflict rows go to needs_review; spending = Mart 500k + Food 300k + Phí quản lý 1.4M = 2,200,000
        self.assertEqual(oct_data["net_spending_vnd"], 2200000)
        conflict_items = [i for i in oct_data["needs_review"] if i["review_reason"] == "duplicate_conflict"]
        self.assertEqual(len(conflict_items), 2)

    def test_november_refund_missing_category_and_needs_review(self) -> None:
        snap = build_snapshot(self.sheets, config=self.cfg, now_dt=self.now)
        nov = snap["months"]["2026-11"]
        # Credit 150k (Chưa phân loại) + Debit Visa 120k (Ăn uống) + Debit 90k (Ăn uống) = 360k,
        # minus matched refund 100k on Mart (clamped at 0 if Mart had 0 in Nov; wait: Mart had 0 in Nov so net Mart = 0, net_spending = max(0, 360k - 100k) = 260k)
        # Wait: let's verify unmatched refund (950k) + #NUM! + unclear Debit (75k) are in needs_review_excluded!
        self.assertEqual(nov["needs_review_excluded_count"], 3)
        self.assertEqual(nov["needs_review_excluded_vnd"], 950000 + 75000)
        self.assertEqual(nov["missing_category_count"], 1)
        cats = {c["category"]: c for c in nov["categories"]}
        self.assertEqual(cats["Chưa phân loại"]["actual_vnd"], 150000)

    def test_reconciliation_and_same_day_comparison(self) -> None:
        snap = build_snapshot(self.sheets, config=self.cfg, now_dt=self.now)
        rec = snap["reconciliation"]
        self.assertIsNotNone(rec)
        self.assertEqual(rec["month"], "2026-10")
        self.assertEqual(rec["report_total_vnd"], 500000)
        self.assertEqual(rec["diff_report_scope_vnd"], 0)

        dec = snap["months"]["2026-12"]
        self.assertTrue(dec["comparison"]["is_same_day_comparison"])
        self.assertEqual(dec["comparison"]["compared_through_day"], 3)
        # In 2026-11 days 1..3: msg-c5 is matched refund (-100k)
        self.assertEqual(dec["comparison"]["prev_period_spending_vnd"], -100000)

    def test_due_items_and_atomic_preserve(self) -> None:
        snap = build_snapshot(self.sheets, config=self.cfg, now_dt=self.now)
        apt_oct = [d for d in snap["upcoming_due_30d"] if d["id"] == "apt-2026-12"]
        self.assertEqual(len(apt_oct), 1)
        self.assertEqual(apt_oct[0]["status"], "scheduled")

        with tempfile.TemporaryDirectory() as tmp:
            out = os.path.join(tmp, "snapshot.json")
            write_snapshot_atomic(snap, out)
            with open(out, "r", encoding="utf-8") as fh:
                before = fh.read()
            bad = {"schema_version": 1}
            with self.assertRaises(ValueError):
                write_snapshot_atomic(bad, out)
            with open(out, "r", encoding="utf-8") as fh:
                after = fh.read()
            self.assertEqual(before, after)


if __name__ == "__main__":
    unittest.main()
