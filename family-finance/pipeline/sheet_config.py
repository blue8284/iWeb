"""Translate business settings in the finance workbook into normalizer inputs."""

from __future__ import annotations

import re
from collections.abc import Iterator
from typing import Any

CONFIG_HEADERS = {
    "Finance Budgets": ("month", "category", "budget_vnd"),
    "Finance Accounts": ("account_code", "account_alias", "card_cutoff_day", "card_due_day"),
    "Finance Settings": ("apartment_due_day",),
    "Finance Overrides": ("transaction_id", "type", "category", "review_reason"),
    "Finance Debit Rules": ("keywords", "type", "category"),
}

TRANSACTION_TYPES = {
    "expense", "income", "refund", "internal_transfer",
    "card_payment", "reimbursable", "needs_review",
}


def _rows(sheets: dict[str, list[list[Any]]], tab: str) -> Iterator[tuple[str, list[str]]]:
    headers = CONFIG_HEADERS[tab]
    rows = sheets.get(tab)
    if not rows or tuple(rows[0][:len(headers)]) != headers:
        raise ValueError(f"{tab}: expected header {', '.join(headers)} in row 1")
    for number, row in enumerate(rows[1:], start=2):
        cells = [str(value).strip() if value is not None else "" for value in row[:len(headers)]]
        if any(cells):
            yield f"{tab} row {number}", cells + [""] * (len(headers) - len(cells))


def _day(value: str, label: str) -> int:
    if not re.fullmatch(r"[0-9]{1,2}", value) or not 1 <= int(value) <= 31:
        raise ValueError(f"{label}: expected a day from 1 to 31")
    return int(value)


def read_sheet_config(sheets: dict[str, list[list[Any]]]) -> dict[str, Any]:
    budgets: dict[str, dict[str, int]] = {}
    for label, (month, category, amount) in _rows(sheets, "Finance Budgets"):
        if month != "default" and not re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])", month):
            raise ValueError(f"{label}: month must be YYYY-MM or default")
        if not category or not re.fullmatch(r"[0-9]+", amount) or int(amount) <= 0:
            raise ValueError(f"{label}: enter a category and a positive whole VND amount")
        category_budgets = budgets.setdefault(month, {})
        if category in category_budgets:
            raise ValueError(f"{label}: duplicate month and category")
        category_budgets[category] = int(amount)

    aliases: dict[str, str] = {}
    cutoffs: dict[str, int] = {}
    due_days: dict[str, int] = {}
    account_codes: set[str] = set()
    for label, (code, alias, cutoff, due) in _rows(sheets, "Finance Accounts"):
        if not re.fullmatch(r"[0-9]{4}", code):
            raise ValueError(f"{label}: account_code must be four digits, formatted as text")
        if code in account_codes:
            raise ValueError(f"{label}: duplicate account_code")
        account_codes.add(code)
        if alias:
            aliases[code] = alias
        if cutoff:
            cutoffs[code] = _day(cutoff, f"{label} card_cutoff_day")
        if due:
            due_days[code] = _day(due, f"{label} card_due_day")

    settings = list(_rows(sheets, "Finance Settings"))
    if len(settings) > 1:
        raise ValueError("Finance Settings: enter at most one apartment_due_day")
    apartment_due_day = _day(settings[0][1][0], settings[0][0]) if settings else None

    overrides: dict[str, dict[str, str]] = {}
    for label, (transaction_id, kind, category, reason) in _rows(sheets, "Finance Overrides"):
        if not transaction_id or not (kind or category or reason):
            raise ValueError(f"{label}: enter a transaction ID and at least one override")
        if kind and kind not in TRANSACTION_TYPES:
            raise ValueError(f"{label}: invalid transaction type")
        if transaction_id in overrides:
            raise ValueError(f"{label}: duplicate transaction_id")
        overrides[transaction_id] = {
            key: value for key, value in (
                ("type", kind), ("category", category), ("review_reason", reason)
            ) if value
        }

    debit_rules = []
    for label, (keywords, kind, category) in _rows(sheets, "Finance Debit Rules"):
        terms = [term.strip() for term in keywords.split("|") if term.strip()]
        if not terms or kind not in TRANSACTION_TYPES or not category:
            raise ValueError(f"{label}: enter keywords, a valid type and a category")
        debit_rules.append({"keywords": terms, "type": kind, "category": category})

    return {
        "budgets": budgets,
        "account_aliases": aliases,
        "card_cutoff_days": cutoffs,
        "card_due_days": due_days,
        "apartment_due_day": apartment_due_day,
        "transaction_overrides": overrides,
        "debit_rules": debit_rules,
    }
