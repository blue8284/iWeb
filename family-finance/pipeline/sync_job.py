"""Scheduled VPS sync job for family-finance snapshot generation."""

from __future__ import annotations

import argparse
import io
import json
import os
import sys
import urllib.request
from typing import Any
from urllib.parse import quote, urlencode

from .normalizer import build_snapshot, write_snapshot_atomic
from .sheet_config import CONFIG_HEADERS, read_sheet_config
from .xlsx_reader import read_xlsx_sheets

SOURCE_TABS = {"Credit", "Debit", "Mapping", "Report", "Apartment management fee"}
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def load_config(config_path: str | None) -> dict[str, Any]:
    if not config_path or not os.path.exists(config_path):
        return {}
    with open(config_path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def fetch_sheet_xlsx(
    spreadsheet_id: str, access_token: str | None = None, *, use_drive_api: bool = False
) -> bytes:
    sheet_id = quote(spreadsheet_id, safe="")
    if use_drive_api:
        query = urlencode({"mimeType": XLSX_MIME})
        url = f"https://www.googleapis.com/drive/v3/files/{sheet_id}/export?{query}"
    else:
        url = f"https://docs.google.com/spreadsheets/d/{sheet_id}/export?format=xlsx"
    headers = {"User-Agent": "family-finance-sync/1.0"}
    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    if len(data) < 1024 or not data.startswith(b"PK"):
        raise RuntimeError("Downloaded file is not a valid XLSX archive (check sharing/auth)")
    return data


def download_sheet_xlsx(spreadsheet_id: str, dest_path: str, access_token: str | None = None) -> None:
    """Save a workbook export for the legacy offline sync mode."""
    data = fetch_sheet_xlsx(spreadsheet_id, access_token)
    os.makedirs(os.path.dirname(os.path.abspath(dest_path)), exist_ok=True)
    tmp_path = f"{dest_path}.tmp.{os.getpid()}"
    with open(tmp_path, "wb") as fh:
        fh.write(data)
    os.replace(tmp_path, dest_path)


def run_sync(
    output_path: str,
    config_path: str | None = None,
    raw_xlsx_path: str | None = None,
    spreadsheet_id: str | None = None,
    skip_download: bool = False,
    sheet_config: bool = False,
) -> dict[str, Any]:
    if sheet_config:
        if config_path or raw_xlsx_path or skip_download:
            raise ValueError("--sheet-config cannot be combined with --config, --xlsx or --skip-download")
        ss_id = spreadsheet_id or os.environ.get("FINANCE_SPREADSHEET_ID")
        token = os.environ.get("GOOGLE_ACCESS_TOKEN")
        if not ss_id or not token:
            raise RuntimeError("--sheet-config requires FINANCE_SPREADSHEET_ID and GOOGLE_ACCESS_TOKEN")

        with io.BytesIO(fetch_sheet_xlsx(ss_id, token, use_drive_api=True)) as workbook:
            sheets = read_xlsx_sheets(workbook, sheet_names=SOURCE_TABS | set(CONFIG_HEADERS))
        missing = {"Credit", "Debit"} - sheets.keys()
        if missing:
            raise ValueError(f"Missing transaction tabs: {', '.join(sorted(missing))}")
        snapshot = build_snapshot(sheets, config=read_sheet_config(sheets))
        snapshot["sources"].extend(CONFIG_HEADERS)
        write_snapshot_atomic(snapshot, output_path)
        return snapshot

    cfg = load_config(config_path)
    ss_id = spreadsheet_id or os.environ.get("FINANCE_SPREADSHEET_ID") or cfg.get("spreadsheet_id")
    token = os.environ.get("GOOGLE_ACCESS_TOKEN") or cfg.get("google_access_token")
    xlsx_path = raw_xlsx_path or cfg.get("raw_xlsx_path")

    if not skip_download:
        if not ss_id:
            raise RuntimeError("Missing FINANCE_SPREADSHEET_ID (env or config)")
        if not xlsx_path:
            raise RuntimeError("Missing raw_xlsx_path")
        download_sheet_xlsx(ss_id, xlsx_path, access_token=token)

    if not xlsx_path or not os.path.exists(xlsx_path):
        raise RuntimeError(f"XLSX source not found: {xlsx_path}")

    sheets = read_xlsx_sheets(xlsx_path, sheet_names=SOURCE_TABS)
    snapshot = build_snapshot(sheets, config=cfg)
    write_snapshot_atomic(snapshot, output_path)
    return snapshot


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Sync family-finance Google Sheet into JSON snapshot")
    parser.add_argument("--output", required=True, help="Output snapshot.json path")
    parser.add_argument("--config", help="Path to private VPS config JSON")
    parser.add_argument("--xlsx", help="Path to cached raw sheet.xlsx")
    parser.add_argument("--skip-download", action="store_true", help="Reuse existing --xlsx file")
    parser.add_argument("--sheet-config", action="store_true", help="Read business settings from Google Sheets")
    args = parser.parse_args(argv)

    try:
        snap = run_sync(
            output_path=args.output,
            config_path=args.config,
            raw_xlsx_path=args.xlsx,
            skip_download=args.skip_download,
            sheet_config=args.sheet_config,
        )
        print(
            json.dumps(
                {
                    "ok": True,
                    "generated_at": snap["generated_at"],
                    "months": len(snap["available_months"]),
                    "records": snap["stats"]["total_records"],
                },
                ensure_ascii=False,
            )
        )
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
