"""Normalize Credit/Debit/Mapping/Apartment fee/Report tabs into a sanitized JSON snapshot."""

from __future__ import annotations

import hashlib
import json
import os
import re
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Any

from .xlsx_reader import VN_TZ, excel_serial_to_dt

ELIGIBLE_STATUSES = {"thành công", "success"}
EXCLUDED_STATUSES = {"hủy", "không thành công", "cancelled", "canceled", "failed", "fail"}

DEFAULT_DEBIT_RULES: list[dict[str, Any]] = [
    {"keywords": ["chuyển nội bộ", "internal"], "type": "internal_transfer", "category": "Chuyển nội bộ"},
    {"keywords": ["trả thẻ", "thanh toán sao kê", "card payment"], "type": "card_payment", "category": "Trả thẻ"},
    {"keywords": ["chi hộ", "chia tiền", "chia cầu lông", "trả hộ"], "type": "reimbursable", "category": "Chi hộ"},
    {"keywords": ["phí quản lý", "bql", "management fee"], "type": "expense", "category": "Phí quản lý"},
    {"keywords": ["cơm", "ăn", "cafe", "bánh", "phở", "bún", "súp", "trái cây", "tiệc", "uống", "food"], "type": "expense", "category": "Ăn uống"},
    {"keywords": ["mua hàng", "shop", "bhx", "coop", "siêu thị", "mart"], "type": "expense", "category": "Mua sắm & Siêu thị"},
    {"keywords": ["xăng", "vé xe", "grab", "gửi xe", "xe"], "type": "expense", "category": "Di chuyển"},
    {"keywords": ["cầu lông", "thể thao", "bga"], "type": "expense", "category": "Giải trí & Thể thao"},
    {"keywords": ["điện", "nước", "internet", "wifi", "nhà"], "type": "expense", "category": "Nhà cửa & Tiện ích"},
    {"keywords": ["thuốc", "bệnh viện", "y tế", "khám"], "type": "expense", "category": "Y tế"},
    {"keywords": ["trả má", "biếu", "gia đình"], "type": "expense", "category": "Gia đình"},
    {"keywords": ["đổi tiền"], "type": "internal_transfer", "category": "Đổi tiền"},
]

CATEGORY_ALIASES = {
    "mart": "Siêu thị & Mart",
    "food & drink": "Ăn uống",
    "big food": "Ăn uống",
    "convenient store": "Cửa hàng tiện lợi",
    "shopping": "Mua sắm",
    "xăng": "Xăng & Di chuyển",
    "travel": "Du lịch & Di chuyển",
    "medical": "Y tế",
    "life": "Sinh hoạt",
    "youtube": "Giải trí & Dịch vụ số",
    "insurence": "Bảo hiểm",
    "insurance": "Bảo hiểm",
    "unknown": "Chưa phân loại",
    "khác": "Chi tiêu khác",
}


def _clean_str(val: Any) -> str:
    if val is None:
        return ""
    return str(val).strip()


def _clean_card_code(val: Any) -> str:
    text = _clean_str(val)
    if text.endswith(".0"):
        text = text[:-2]
    return text


def _parse_amount(val: Any) -> float | None:
    if val is None or isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        return float(val)
    text = _clean_str(val)
    if not text or text.startswith("#"):
        return None
    try:
        return float(text.replace(",", ""))
    except ValueError:
        return None


def _parse_dt(val: Any) -> datetime | None:
    if val is None:
        return None
    if isinstance(val, datetime):
        return val if val.tzinfo else val.replace(tzinfo=VN_TZ)
    dt = excel_serial_to_dt(val)
    if dt is not None:
        return dt
    text = _clean_str(val)
    if not text or text.lower() in {"not found", "none"}:
        return None
    for fmt in (
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d %H:%M",
        "%Y-%m-%d",
        "%d/%m/%Y %H:%M:%S",
        "%d/%m/%Y %H:%M",
        "%d/%m/%Y",
        "%d-%m-%Y %H:%M:%S",
        "%d-%m-%Y %H:%M",
        "%d-%m-%Y",
    ):
        try:
            return datetime.strptime(text, fmt).replace(tzinfo=VN_TZ)
        except ValueError:
            continue
    return None


def resolve_transaction_dt(trans_raw: Any, received_raw: Any) -> tuple[datetime | None, str]:
    """Resolve transaction timestamp in Asia/Ho_Chi_Minh with US-locale swap correction and fallback."""
    rec_dt = _parse_dt(received_raw)
    tr_dt = _parse_dt(trans_raw)
    if tr_dt is None:
        return rec_dt, "received_fallback"
    if rec_dt is None:
        return tr_dt, "trans_date"

    # Google Sheets US-locale parsing can swap day/month when dd <= 12 (e.g. 09/07 -> Sep 7).
    if abs((tr_dt - rec_dt).total_seconds()) > 10 * 86400 and tr_dt.day <= 12:
        try:
            swapped = tr_dt.replace(month=tr_dt.day, day=tr_dt.month)
            if abs((swapped - rec_dt).total_seconds()) <= 3 * 86400:
                return swapped, "trans_date"
        except ValueError:
            pass

    if abs((tr_dt - rec_dt).total_seconds()) > 35 * 86400:
        return rec_dt, "received_fallback"
    return tr_dt, "trans_date"


def _add_month(ym: str, delta: int) -> str:
    year, month = int(ym[:4]), int(ym[5:7])
    total = year * 12 + (month - 1) + delta
    return f"{total // 12:04d}-{total % 12 + 1:02d}"


def compute_statement_month(tx_dt: datetime, cutoff_day: int) -> str:
    """Compute statement YYYY-MM using the same cutoff convention as Credit!report_date."""
    ym = tx_dt.strftime("%Y-%m")
    if cutoff_day >= 28:
        return ym
    if tx_dt.day > cutoff_day:
        return _add_month(ym, 1)
    return ym


def _short_id(source: str, mess_id: str, fallback_seed: str) -> str:
    raw = f"{source}:{mess_id or fallback_seed}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:12]


def _normalize_category(raw_cat: str) -> str:
    key = raw_cat.strip().lower()
    if not key:
        return "Chưa phân loại"
    return CATEGORY_ALIASES.get(key, raw_cat.strip())


def _extract_mapping(rows: list[list[Any]]) -> tuple[list[tuple[re.Pattern[str], str]], dict[str, str], dict[str, dict[str, Any]]]:
    patterns: list[tuple[re.Pattern[str], str]] = []
    name_to_cate: dict[str, str] = {}
    cards: dict[str, dict[str, Any]] = {}
    for row in rows[1:]:
        if len(row) >= 2 and _clean_str(row[0]) and _clean_str(row[1]):
            try:
                patterns.append((re.compile(_clean_str(row[0]), re.IGNORECASE), _clean_str(row[1])))
            except re.error:
                pass
        if len(row) >= 6 and _clean_str(row[4]) and _clean_str(row[5]):
            name_to_cate[_clean_str(row[4]).lower()] = _clean_str(row[5])
        if len(row) >= 10 and _clean_card_code(row[7]):
            code = _clean_card_code(row[7])
            cutoff_from = int(float(row[9])) if len(row) > 9 and _parse_amount(row[9]) else 31
            cutoff_to = int(float(row[10])) if len(row) > 10 and _parse_amount(row[10]) else cutoff_from
            cards[code] = {
                "sheet_label": _clean_str(row[8]) or f"Card {code}",
                "cutoff_day": cutoff_from,
                "cutoff_to": cutoff_to,
            }
    return patterns, name_to_cate, cards


def _row_dict(headers: list[Any], row: list[Any]) -> dict[str, Any]:
    return {_clean_str(headers[i]): (row[i] if i < len(row) else None) for i in range(len(headers)) if _clean_str(headers[i])}


def _apply_debit_rules(text_blob: str, cate1: str, cate2: str, rules: list[dict[str, Any]]) -> tuple[str, str]:
    joined = " ".join(part for part in (cate1, cate2, text_blob) if part).lower()
    for rule in rules:
        if any(kw.lower() in joined for kw in rule.get("keywords", [])):
            return rule["type"], rule["category"]
    if cate1:
        return "expense", _normalize_category(cate1)
    if cate2 and cate2.lower() not in {"khác", "unknown"}:
        return "expense", _normalize_category(cate2)
    return "needs_review", "Cần duyệt"


def _classify_credit_row(
    amount: float,
    merchant: str,
    raw_def: str,
    cate1: str,
) -> tuple[str, str, str | None]:
    low_m = merchant.lower()
    low_c1 = cate1.lower()
    low_def = raw_def.lower()
    if amount > 0:
        if "trả thẻ" in low_m or "thanh toán sao kê" in low_c1 or low_def == "plus":
            return "card_payment", "Trả thẻ", None
        return "refund", _normalize_category(raw_def), None
    if cate1:
        if "thanh toán sao kê" in low_c1 or "trả thẻ" in low_c1:
            return "card_payment", "Trả thẻ", None
        if "chi hộ" in low_c1:
            return "reimbursable", "Chi hộ", None
    cat = _normalize_category(raw_def)
    if cat == "Chưa phân loại" and cate1:
        cat = _normalize_category(cate1)
    return "expense", cat, ("missing_category" if cat == "Chưa phân loại" else None)


def _match_refunds(records: list[dict[str, Any]]) -> None:
    expenses_by_cat: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for rec in sorted(records, key=lambda r: r["transaction_date"]):
        if rec["type"] == "expense" and rec["amount"] < 0:
            expenses_by_cat[rec["category"]].append(rec)

    for rec in sorted(records, key=lambda r: r["transaction_date"]):
        if rec["type"] != "refund":
            continue
        ref_amt = abs(rec["amount"])
        candidates = [
            e for e in expenses_by_cat.get(rec["category"], [])
            if e["transaction_date"] <= rec["transaction_date"] and abs(e["amount"]) >= ref_amt
        ]
        # Prefer exact merchant label match first, then closest date within 90 days.
        same_merchant = [c for c in candidates if c["merchant_label"] and c["merchant_label"] == rec["merchant_label"]]
        chosen = (same_merchant[-1] if same_merchant else (candidates[-1] if candidates else None))
        if chosen is not None:
            rec["linked_transaction_id"] = chosen["id"]
            rec["review_reason"] = None
        else:
            rec["type"] = "needs_review"
            rec["review_reason"] = "unmatched_refund"


def _compute_report_reconciliation(
    report_rows: list[list[Any]],
    credit_rows: list[list[Any]],
    cards_cfg: dict[str, dict[str, Any]],
) -> dict[str, Any] | None:
    if len(report_rows) < 5:
        return None
    report_month = _clean_str(report_rows[0][2] if len(report_rows[0]) > 2 else "")
    report_total = _parse_amount(report_rows[0][5] if len(report_rows[0]) > 5 else None)
    if not report_month or report_total is None:
        return None

    # Report!D5:G5 covers Credit cards excluding Debit Visa (9752) and bank accounts.
    report_card_codes = [
        _clean_card_code(c) for c in (report_rows[2][3:7] if len(report_rows[2]) > 2 else [])
        if _clean_card_code(c)
    ]
    headers = credit_rows[0] if credit_rows else []
    scope_sum = 0.0
    all_credit_sum = 0.0
    for idx, row in enumerate(credit_rows[1:], start=2):
        d = _row_dict(headers, row)
        if not _clean_str(d.get("Received date")):
            continue
        amt = _parse_amount(d.get("Amount"))
        if amt is None or amt >= 0:
            continue
        card_code = _clean_card_code(d.get("Last 4"))
        rep_date = _clean_str(d.get("report_date"))
        if rep_date == report_month:
            all_credit_sum += amt
            if card_code in report_card_codes:
                scope_sum += amt

    return {
        "month": report_month,
        "report_total_vnd": round(abs(report_total)),
        "pipeline_report_scope_vnd": round(abs(scope_sum)),
        "pipeline_all_credit_vnd": round(abs(all_credit_sum)),
        "diff_report_scope_vnd": round(abs(report_total) - abs(scope_sum)),
        "scope_note": "Report!F1 cộng D5:G5 theo report_date của 4 thẻ tín dụng, không gồm Debit Visa và tài khoản Debit.",
    }


def build_snapshot(
    sheets: dict[str, list[list[Any]]],
    config: dict[str, Any] | None = None,
    now_dt: datetime | None = None,
) -> dict[str, Any]:
    """Build a sanitized, dashboard-ready JSON snapshot from raw sheet tabs and VPS config."""
    cfg = config or {}
    now = now_dt.astimezone(VN_TZ) if now_dt else datetime.now(VN_TZ)
    patterns, name_to_cate, mapping_cards = _extract_mapping(sheets.get("Mapping", []))

    account_aliases: dict[str, str] = cfg.get("account_aliases", {})
    card_due_days: dict[str, int] = cfg.get("card_due_days", {})
    card_cutoffs: dict[str, int] = cfg.get("card_cutoff_days", {})
    overrides_by_id: dict[str, dict[str, str]] = cfg.get("transaction_overrides", {})
    debit_rules: list[dict[str, Any]] = cfg.get("debit_rules", DEFAULT_DEBIT_RULES)
    budgets: dict[str, dict[str, float]] = cfg.get("budgets", {})
    apt_due_day: int | None = cfg.get("apartment_due_day")

    raw_records: list[dict[str, Any]] = []
    excluded_counts: dict[str, int] = defaultdict(int)
    dup_merged = 0
    seen_by_key: dict[str, dict[str, Any]] = {}

    for source_name in ("Credit", "Debit"):
        rows = sheets.get(source_name, [])
        if not rows:
            continue
        headers = rows[0]
        for row_idx, row in enumerate(rows[1:], start=2):
            d = _row_dict(headers, row)
            if not _clean_str(d.get("Received date")) and not _clean_str(d.get("Amount")):
                continue

            status_raw = _clean_str(d.get("Status"))
            status_low = status_raw.lower()
            if status_low in EXCLUDED_STATUSES:
                excluded_counts["cancelled_or_failed"] += 1
                continue
            if status_low not in ELIGIBLE_STATUSES:
                excluded_counts["unknown_status"] += 1

            card_code = _clean_card_code(d.get("Last 4"))
            card_meta = mapping_cards.get(card_code, {})
            alias = account_aliases.get(card_code) or card_meta.get("sheet_label") or f"{source_name} *{card_code[-4:]}"
            cutoff_day = int(card_cutoffs.get(card_code, card_meta.get("cutoff_day", 31)))

            tx_dt, date_source = resolve_transaction_dt(d.get("TransDate"), d.get("Received date"))
            if tx_dt is None:
                tx_dt = now
                date_source = "sync_fallback"

            tx_month = tx_dt.strftime("%Y-%m")
            stmt_month = compute_statement_month(tx_dt, cutoff_day) if source_name == "Credit" else tx_month
            mess_id = _clean_str(d.get("Mess ID"))
            rec_id = _short_id(source_name, mess_id, f"{row_idx}:{tx_dt.isoformat()}")

            amt = _parse_amount(d.get("Amount"))
            if amt is None:
                raw_records.append({
                    "id": rec_id,
                    "source": source_name.lower(),
                    "account_code": card_code,
                    "account_alias": alias,
                    "transaction_date": tx_dt.strftime("%Y-%m-%d %H:%M"),
                    "transaction_month": tx_month,
                    "statement_month": stmt_month,
                    "amount": 0.0,
                    "currency": "VND",
                    "status": status_raw or "Unknown",
                    "type": "needs_review",
                    "category": "Cần duyệt",
                    "review_reason": "invalid_amount",
                    "merchant_label": _clean_str(d.get("mapping")) or "Dữ liệu lỗi số tiền",
                    "date_source": date_source,
                    "linked_transaction_id": None,
                })
                continue

            if source_name == "Credit":
                pay_to = _clean_str(d.get("PayTo"))
                merchant = _clean_str(d.get("mapping"))
                if not merchant and pay_to:
                    for pat, mapped_name in patterns:
                        if pat.search(pay_to):
                            merchant = mapped_name
                            break
                raw_def = _clean_str(d.get("def"))
                if not raw_def and merchant:
                    raw_def = name_to_cate.get(merchant.lower(), "")
                tx_type, category, review_reason = _classify_credit_row(
                    amt, merchant or pay_to, raw_def, _clean_str(d.get("cate1"))
                )
                merchant_label = merchant or ("Cửa hàng chưa map" if tx_type == "expense" else category)
            else:
                cate1 = _clean_str(d.get("cate1"))
                cate2 = _clean_str(d.get("cate2"))
                desc = _clean_str(d.get("Describe"))
                if amt > 0:
                    tx_type, category, review_reason = "income", "Thu nhập / Hoàn tiền", "needs_classification"
                else:
                    tx_type, category = _apply_debit_rules(desc, cate1, cate2, debit_rules)
                    review_reason = "needs_classification" if tx_type == "needs_review" else None
                merchant_label = cate1 or cate2 or "Chuyển khoản"

            if status_low not in ELIGIBLE_STATUSES and tx_type != "needs_review":
                tx_type = "needs_review"
                review_reason = "unknown_status"

            if rec_id in overrides_by_id:
                ov = overrides_by_id[rec_id]
                tx_type = ov.get("type", tx_type)
                category = ov.get("category", category)
                review_reason = ov.get("review_reason", None if tx_type != "needs_review" else review_reason)

            rec = {
                "id": rec_id,
                "source": source_name.lower(),
                "account_code": card_code,
                "account_alias": alias,
                "transaction_date": tx_dt.strftime("%Y-%m-%d %H:%M"),
                "transaction_month": tx_month,
                "statement_month": stmt_month,
                "amount": round(amt),
                "currency": "VND",
                "status": status_raw,
                "type": tx_type,
                "category": category,
                "review_reason": review_reason,
                "merchant_label": merchant_label,
                "date_source": date_source,
                "linked_transaction_id": None,
            }

            dedup_key = f"{source_name.lower()}:{mess_id}" if mess_id else f"row:{source_name.lower()}:{row_idx}"
            if mess_id and dedup_key in seen_by_key:
                prev = seen_by_key[dedup_key]
                same_content = (
                    prev["amount"] == rec["amount"]
                    and prev["account_alias"] == rec["account_alias"]
                    and prev["transaction_date"][:10] == rec["transaction_date"][:10]
                    and prev["merchant_label"].lower() == rec["merchant_label"].lower()
                )
                if same_content:
                    dup_merged += 1
                    continue
                prev["type"] = "needs_review"
                prev["category"] = "Cần duyệt"
                prev["review_reason"] = "duplicate_conflict"
                rec["id"] = _short_id(source_name, mess_id, f"dup:{row_idx}")
                rec["type"] = "needs_review"
                rec["category"] = "Cần duyệt"
                rec["review_reason"] = "duplicate_conflict"
            else:
                seen_by_key[dedup_key] = rec

            raw_records.append(rec)

    _match_refunds(raw_records)

    # Aggregate months
    all_months = sorted({r["transaction_month"] for r in raw_records} | {r["statement_month"] for r in raw_records})
    current_ym = now.strftime("%Y-%m")
    if current_ym not in all_months:
        all_months.append(current_ym)
        all_months.sort()

    # Apartment management fees
    apt_fees: list[dict[str, Any]] = []
    apt_rows = sheets.get("Apartment management fee", [])
    for row in apt_rows[1:]:
        if not row or row[0] is None:
            continue
        dt = _parse_dt(row[0])
        amt = _parse_amount(row[1] if len(row) > 1 else None)
        if dt is None or amt is None:
            continue
        ym = dt.strftime("%Y-%m")
        apt_fees.append({"month": ym, "amount_vnd": round(abs(amt))})

    # Match debit management fee payments by month
    apt_paid_months: set[str] = set()
    for r in raw_records:
        if r["category"] == "Phí quản lý" and r["amount"] < 0:
            apt_paid_months.add(r["transaction_month"])

    # Card payments by statement month (or matching month)
    card_paid_by_acct_month: dict[tuple[str, str], float] = defaultdict(float)
    for r in raw_records:
        if r["type"] == "card_payment" and r["amount"] > 0:
            card_paid_by_acct_month[(r["account_alias"], r["statement_month"])] += r["amount"]
            card_paid_by_acct_month[(r["account_alias"], _add_month(r["statement_month"], -1))] += r["amount"]

    # Build statement breakdown and upcoming due items
    stmt_charges: dict[tuple[str, str, str], float] = defaultdict(float)
    for r in raw_records:
        if r["source"] == "credit" and r["type"] == "expense" and r["amount"] < 0:
            stmt_charges[(r["statement_month"], r["account_code"], r["account_alias"])] += abs(r["amount"])

    statements_by_month: dict[str, list[dict[str, Any]]] = defaultdict(list)
    all_due_items: list[dict[str, Any]] = []
    for (stmt_ym, code, alias), charge in sorted(stmt_charges.items()):
        due_day = card_due_days.get(code)
        due_date = f"{stmt_ym}-{int(due_day):02d}" if due_day else None
        paid_amt = card_paid_by_acct_month.get((alias, stmt_ym), 0.0)
        if paid_amt >= charge * 0.9:
            status = "paid"
        elif due_date and due_date >= now.strftime("%Y-%m-%d"):
            status = "scheduled"
        else:
            status = "unpaid"
        item = {
            "id": f"stmt-{stmt_ym}-{alias}",
            "kind": "card_statement",
            "title": f"Sao kê {alias} ({stmt_ym})",
            "account_alias": alias,
            "statement_month": stmt_ym,
            "due_date": due_date,
            "amount_vnd": round(charge),
            "status": status,
        }
        statements_by_month[stmt_ym].append(item)
        all_due_items.append(item)

    for fee in apt_fees:
        ym = fee["month"]
        due_date = f"{ym}-{int(apt_due_day):02d}" if apt_due_day else None
        is_paid = ym in apt_paid_months
        status = "paid" if is_paid else ("scheduled" if due_date and due_date >= now.strftime("%Y-%m-%d") else "unpaid")
        all_due_items.append({
            "id": f"apt-{ym}",
            "kind": "management_fee",
            "title": f"Phí quản lý căn hộ ({ym})",
            "account_alias": "BQL Căn hộ",
            "statement_month": ym,
            "due_date": due_date,
            "amount_vnd": fee["amount_vnd"],
            "status": status,
        })

    horizon_end = (now.date() + timedelta(days=30)).strftime("%Y-%m-%d")
    horizon_start = (now.date() - timedelta(days=7)).strftime("%Y-%m-%d")
    upcoming_30d = [
        item for item in all_due_items
        if item["due_date"] and horizon_start <= item["due_date"] <= horizon_end
    ]
    missing_due_items = [
        item for item in all_due_items
        if not item["due_date"] and item["statement_month"] >= _add_month(current_ym, -2)
    ]

    # Monthly summaries
    months_summary: dict[str, Any] = {}
    for ym in all_months:
        month_recs = [r for r in raw_records if r["transaction_month"] == ym]
        cat_totals: dict[str, float] = defaultdict(float)
        net_spending = 0.0
        reimbursable_total = 0.0
        internal_total = 0.0
        card_payment_total = 0.0
        needs_review_excluded: list[dict[str, Any]] = []
        missing_cat_items: list[dict[str, Any]] = []

        for r in month_recs:
            if r["type"] == "expense":
                amt = abs(r["amount"])
                cat_totals[r["category"]] += amt
                net_spending += amt
                if r["review_reason"] == "missing_category":
                    missing_cat_items.append(r)
            elif r["type"] == "refund":
                amt = abs(r["amount"])
                cat_totals[r["category"]] -= amt
                net_spending -= amt
            elif r["type"] == "reimbursable":
                reimbursable_total += abs(r["amount"])
            elif r["type"] == "internal_transfer":
                internal_total += abs(r["amount"])
            elif r["type"] == "card_payment":
                card_payment_total += abs(r["amount"])
            elif r["type"] == "needs_review":
                needs_review_excluded.append(r)

        month_budgets = budgets.get(ym, budgets.get("default", {}))
        all_cats = sorted(set(cat_totals.keys()) | set(month_budgets.keys()), key=lambda c: (-cat_totals.get(c, 0), c))
        categories_list = []
        budgeted_remaining_total = 0.0
        has_any_budget = False
        for cat in all_cats:
            actual = round(cat_totals.get(cat, 0.0))
            b_val = month_budgets.get(cat)
            if b_val is not None:
                has_any_budget = True
                rem = round(b_val - actual)
                budgeted_remaining_total += rem
                categories_list.append({
                    "category": cat,
                    "actual_vnd": actual,
                    "budget_vnd": round(b_val),
                    "remaining_vnd": rem,
                    "over_budget": actual > b_val,
                })
            else:
                categories_list.append({
                    "category": cat,
                    "actual_vnd": actual,
                    "budget_vnd": None,
                    "remaining_vnd": None,
                    "over_budget": False,
                })

        # Same-day comparison against previous month if ym is active current month
        prev_ym = _add_month(ym, -1)
        is_ongoing = ym == current_ym
        cutoff_day = now.day if is_ongoing else 31
        prev_same_day_total = 0.0
        for r in raw_records:
            if r["transaction_month"] == prev_ym:
                day_num = int(r["transaction_date"][8:10])
                if day_num <= cutoff_day:
                    if r["type"] == "expense":
                        prev_same_day_total += abs(r["amount"])
                    elif r["type"] == "refund":
                        prev_same_day_total -= abs(r["amount"])

        review_items = needs_review_excluded + missing_cat_items
        sanitized_review = [
            {
                "id": r["id"],
                "source": r["source"],
                "account_alias": r["account_alias"],
                "transaction_date": r["transaction_date"],
                "amount_vnd": abs(r["amount"]),
                "category": r["category"],
                "review_reason": r["review_reason"] or "needs_classification",
                "merchant_label": r["merchant_label"],
                "in_total": r["type"] == "expense",
            }
            for r in review_items
        ]

        months_summary[ym] = {
            "month": ym,
            "net_spending_vnd": round(net_spending),
            "budget_remaining_vnd": round(budgeted_remaining_total) if has_any_budget else None,
            "reimbursable_vnd": round(reimbursable_total),
            "internal_transfer_vnd": round(internal_total),
            "card_payment_vnd": round(card_payment_total),
            "needs_review_excluded_count": len(needs_review_excluded),
            "needs_review_excluded_vnd": round(sum(abs(r["amount"]) for r in needs_review_excluded)),
            "missing_category_count": len(missing_cat_items),
            "categories": categories_list,
            "statements": statements_by_month.get(ym, []),
            "needs_review": sanitized_review,
            "comparison": {
                "prev_month": prev_ym,
                "is_same_day_comparison": is_ongoing,
                "compared_through_day": cutoff_day,
                "prev_period_spending_vnd": round(prev_same_day_total),
                "label": f"01–{cutoff_day:02d}/{ym[5:7]} so với 01–{cutoff_day:02d}/{prev_ym[5:7]}" if is_ongoing else f"Cả tháng {ym[5:7]} so với tháng {prev_ym[5:7]}",
            },
        }

    # Global 6-month trend lookup
    reconciliation = _compute_report_reconciliation(
        sheets.get("Report", []),
        sheets.get("Credit", []),
        mapping_cards,
    )

    covered_accounts = sorted({
        f"{r['account_alias']} ({r['source']})"
        for r in raw_records if r.get("account_alias")
    })

    return {
        "schema_version": 1,
        "generated_at": now.isoformat(),
        "timezone": "Asia/Ho_Chi_Minh",
        "data_status": "ok",
        "sources": ["Credit", "Debit", "Mapping", "Apartment management fee"],
        "covered_accounts": covered_accounts,
        "stats": {
            "total_records": len(raw_records),
            "duplicates_merged": dup_merged,
            "excluded_counts": dict(excluded_counts),
        },
        "reconciliation": reconciliation,
        "upcoming_due_30d": upcoming_30d,
        "missing_due_date_items": missing_due_items,
        "available_months": all_months,
        "default_month": current_ym,
        "months": months_summary,
    }


def validate_snapshot(snapshot: dict[str, Any]) -> None:
    """Validate snapshot invariants before replacing the served JSON file."""
    required_keys = {"schema_version", "generated_at", "available_months", "months", "upcoming_due_30d"}
    missing = required_keys - set(snapshot.keys())
    if missing:
        raise ValueError(f"Snapshot missing keys: {sorted(missing)}")
    if not snapshot["available_months"]:
        raise ValueError("Snapshot contains no available months")
    for ym, m in snapshot["months"].items():
        cat_sum = sum(c["actual_vnd"] for c in m["categories"])
        if cat_sum != m["net_spending_vnd"]:
            raise ValueError(f"Category sum {cat_sum} != net_spending {m['net_spending_vnd']} in {ym}")


def write_snapshot_atomic(snapshot: dict[str, Any], target_path: str) -> None:
    """Validate and atomically write snapshot JSON so sync errors keep the previous good file."""
    validate_snapshot(snapshot)
    os.makedirs(os.path.dirname(os.path.abspath(target_path)), exist_ok=True)
    tmp_path = f"{target_path}.tmp.{os.getpid()}"
    with open(tmp_path, "w", encoding="utf-8") as fh:
        json.dump(snapshot, fh, ensure_ascii=False, indent=2)
    os.replace(tmp_path, target_path)
