"""Checks for the Google Sheets configuration contract."""

from __future__ import annotations

import unittest

from pipeline.sheet_config import CONFIG_HEADERS, read_sheet_config


class SheetConfigTest(unittest.TestCase):
    def setUp(self) -> None:
        self.sheets = {name: [list(headers)] for name, headers in CONFIG_HEADERS.items()}

    def test_translates_all_tabs_without_losing_zero_padded_codes(self) -> None:
        self.sheets["Finance Budgets"] += [["default", "Ăn uống", 800000], ["2026-12", "Ăn uống", 900000]]
        self.sheets["Finance Accounts"].append(["0042", "Thẻ gia đình", 20, 10])
        self.sheets["Finance Settings"].append([15])
        self.sheets["Finance Overrides"].append(["debit-1", "", "Ăn uống"])
        self.sheets["Finance Debit Rules"].append(["cơm | phở", "expense", "Ăn uống"])

        config = read_sheet_config(self.sheets)
        self.assertEqual(config["budgets"], {
            "default": {"Ăn uống": 800000}, "2026-12": {"Ăn uống": 900000}
        })
        self.assertEqual(config["account_aliases"], {"0042": "Thẻ gia đình"})
        self.assertEqual(config["card_cutoff_days"], {"0042": 20})
        self.assertEqual(config["card_due_days"], {"0042": 10})
        self.assertEqual(config["apartment_due_day"], 15)
        self.assertEqual(config["transaction_overrides"], {"debit-1": {"category": "Ăn uống"}})
        self.assertEqual(config["debit_rules"], [
            {"keywords": ["cơm", "phở"], "type": "expense", "category": "Ăn uống"}
        ])

    def test_rejects_missing_tab_and_duplicate_budget(self) -> None:
        headers = self.sheets.pop("Finance Settings")
        with self.assertRaisesRegex(ValueError, "Finance Settings"):
            read_sheet_config(self.sheets)
        self.sheets["Finance Settings"] = headers
        self.sheets["Finance Budgets"] += [
            ["default", "Ăn uống", 800000], ["default", "Ăn uống", 900000]
        ]
        with self.assertRaisesRegex(ValueError, "Finance Budgets row 3"):
            read_sheet_config(self.sheets)
