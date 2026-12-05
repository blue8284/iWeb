"""Zero-dependency .xlsx reader using stdlib zipfile + ElementTree."""

from __future__ import annotations

import re
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from typing import BinaryIO

VN_TZ = timezone(timedelta(hours=7))
EXCEL_EPOCH = datetime(1899, 12, 30, tzinfo=VN_TZ)

NS = {
    "s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
}


def _col_index(cell_ref: str) -> int:
    match = re.match(r"([A-Z]+)", cell_ref)
    if not match:
        return 0
    idx = 0
    for ch in match.group(1):
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def excel_serial_to_dt(value: str | float | int | None) -> datetime | None:
    """Convert an Excel serial day number into a timezone-aware Asia/Ho_Chi_Minh datetime."""
    if value is None or isinstance(value, bool):
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    if num < 20000 or num > 80000:
        return None
    return EXCEL_EPOCH + timedelta(days=num)


def read_xlsx_sheets(path: str | BinaryIO, sheet_names: set[str] | None = None) -> dict[str, list[list[str | None]]]:
    """Read raw cell values from an .xlsx file keyed by sheet name."""
    with zipfile.ZipFile(path) as zf:
        shared: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            sst = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in sst.findall("s:si", NS):
                shared.append("".join(t.text or "" for t in si.findall(".//s:t", NS)))

        wb = ET.fromstring(zf.read("xl/workbook.xml"))
        rels = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
        rel_map = {r.attrib["Id"]: r.attrib["Target"] for r in rels}

        sheets: dict[str, list[list[str | None]]] = {}
        rel_attr = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
        for sh in wb.findall(".//s:sheet", NS):
            name = sh.attrib["name"]
            if sheet_names is not None and name not in sheet_names:
                continue
            rid = sh.attrib[rel_attr]
            target = ("xl/" + rel_map[rid].lstrip("/")).replace("xl/xl/", "xl/")
            root = ET.fromstring(zf.read(target))
            rows: list[list[str | None]] = []
            for r_el in root.findall(".//s:sheetData/s:row", NS):
                row_vals: dict[int, str | None] = {}
                for c_el in r_el.findall("s:c", NS):
                    idx = _col_index(c_el.attrib.get("r", "A1"))
                    c_type = c_el.attrib.get("t", "")
                    v_el = c_el.find("s:v", NS)
                    is_el = c_el.find("s:is", NS)
                    val: str | None = None
                    if c_type == "s" and v_el is not None and v_el.text is not None:
                        val = shared[int(v_el.text)]
                    elif c_type == "inlineStr" and is_el is not None:
                        val = "".join(t.text or "" for t in is_el.findall(".//s:t", NS))
                    elif v_el is not None:
                        val = v_el.text
                    row_vals[idx] = val
                if row_vals:
                    max_col = max(row_vals.keys()) + 1
                    rows.append([row_vals.get(i) for i in range(max_col)])
            sheets[name] = rows
        return sheets
