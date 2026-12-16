import csv
import io
import re
from datetime import date, datetime
from typing import Any, Optional
import openpyxl

CANONICAL_FIELDS = [
    ("full_name", "Buyer Name *"),
    ("allocation_ref", "Reg. No / Allocation Ref (Optional)"),
    ("plot_number", "Plot Number (Optional)"),
    ("estate_name", "Estate Column (Mixed Sheets)"),
    ("email", "Email"),
    ("phone", "Phone"),
    ("address", "Address"),
    ("size_sqm", "Size (SQM)"),
    ("price", "Contract Price"),
    ("total_paid_bf", "Total Paid BF"),
    ("paid_mtd", "Paid MTD"),
    ("total_paid_td", "Total Paid TD"),
    ("balance_left", "Balance Left"),
    ("start_date", "Start Date"),
    ("end_date", "End Date"),
    ("plan_months", "Plan Duration (Months)"),
    ("realtor_name", "Realtor / Tier 1 Name"),
    ("realtor_pct", "Realtor % / Comm"),
    ("upline1_name", "Upline 1 / Tier 2 Name"),
    ("upline1_pct", "Upline 1 % / Comm"),
    ("upline2_name", "Upline 2 / Tier 3 Name"),
    ("upline2_pct", "Upline 2 % / Comm"),
    ("levy_dd_inf", "D&D / INF Levy"),
    ("late_penalty", "Late Penalty"),
]

_EXACT_ALIASES: dict[str, str] = {
    "name": "full_name",
    "client": "full_name",
    "client name": "full_name",
    "buyer": "full_name",
    "buyer name": "full_name",
    "full name": "full_name",
    "fullname": "full_name",
    "reg no": "allocation_ref",
    "reg. no": "allocation_ref",
    "reg.no": "allocation_ref",
    "reg number": "allocation_ref",
    "file no": "allocation_ref",
    "allocation ref": "allocation_ref",
    "plot": "plot_number",
    "plot no": "plot_number",
    "plot number": "plot_number",
    "estate": "estate_name",
    "estate name": "estate_name",
    "email": "email",
    "e-mail": "email",
    "email address": "email",
    "phone": "phone",
    "phone no": "phone",
    "phone number": "phone",
    "tel": "phone",
    "mobile": "phone",
    "address": "address",
    "residential address": "address",
    "size": "size_sqm",
    "size (sqm)": "size_sqm",
    "size sqm": "size_sqm",
    "sqm": "size_sqm",
    "price": "price",
    "total price": "price",
    "amount": "price",
    "cost": "price",
    "total paid bf": "total_paid_bf",
    "paid bf": "total_paid_bf",
    "bf": "total_paid_bf",
    "paid mtd": "paid_mtd",
    "mtd": "paid_mtd",
    "total paid td": "total_paid_td",
    "paid td": "total_paid_td",
    "total paid": "total_paid_td",
    "balance left": "balance_left",
    "balance": "balance_left",
    "outstanding": "balance_left",
    "start date": "start_date",
    "end date": "end_date",
    "plan(months)": "plan_months",
    "plan (months)": "plan_months",
    "plan months": "plan_months",
    "plan": "plan_months",
    "duration": "plan_months",
    "realtor": "realtor_name",
    "agent": "realtor_name",
    "marketer": "realtor_name",
    "upline 1": "upline1_name",
    "upline1": "upline1_name",
    "upline 2": "upline2_name",
    "upline2": "upline2_name",
    "d&d / inf": "levy_dd_inf",
    "d&d/inf": "levy_dd_inf",
    "d&d": "levy_dd_inf",
    "inf": "levy_dd_inf",
    "development levy": "levy_dd_inf",
    "late penalty": "late_penalty",
    "penalty": "late_penalty",
}


def _clean_header(raw: Any) -> str:
    if raw is None:
        return ""
    return re.sub(r"\s+", " ", str(raw).strip())


def parse_numeric(val: Any) -> float:
    if val is None or isinstance(val, bool):
        return 0.0
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip()
    if not s or s in {"-", "—", "nil", "NIL", "N/A", "n/a"}:
        return 0.0
    cleaned = re.sub(r"[^0-9.\-]", "", s)
    try:
        return float(cleaned) if cleaned and cleaned not in {"-", "."} else 0.0
    except ValueError:
        return 0.0


def parse_date_cell(val: Any) -> Optional[str]:
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.date().isoformat()
    if isinstance(val, date):
        return val.isoformat()
    s = str(val).strip()
    return s or None


def _is_pct_header(header: str) -> Optional[float]:
    m = re.match(r"^\s*(\d+(?:\.\d+)?)\s*%\s*$", header)
    if m:
        return float(m.group(1))
    return None


def auto_map_headers(headers: list[str]) -> dict[str, str]:
    """Guess {canonical_field: source_header} from arbitrary spreadsheet headers (including positional % columns)."""
    mapping: dict[str, str] = {}
    last_person_role: Optional[str] = None
    for h in headers:
        if not h:
            continue
        low = h.lower()
        if low in _EXACT_ALIASES:
            field = _EXACT_ALIASES[low]
            mapping.setdefault(field, h)
            if field in {"realtor_name", "upline1_name", "upline2_name"}:
                last_person_role = field
            continue
        # Handle positional "10%", "3%", "2%" right after REALTOR / UPLINE 1 / UPLINE 2
        if _is_pct_header(h) is not None or "comm" in low or "%" in low:
            if last_person_role == "realtor_name" and "realtor_pct" not in mapping:
                mapping["realtor_pct"] = h
                continue
            if last_person_role == "upline1_name" and "upline1_pct" not in mapping:
                mapping["upline1_pct"] = h
                continue
            if last_person_role == "upline2_name" and "upline2_pct" not in mapping:
                mapping["upline2_pct"] = h
                continue
        # Fuzzy substring fallbacks
        if "reg" in low and "no" in low and "allocation_ref" not in mapping:
            mapping["allocation_ref"] = h
        elif "realtor" in low and "realtor_name" not in mapping:
            mapping["realtor_name"] = h
            last_person_role = "realtor_name"
        elif "upline" in low and "1" in low and "upline1_name" not in mapping:
            mapping["upline1_name"] = h
            last_person_role = "upline1_name"
        elif "upline" in low and "2" in low and "upline2_name" not in mapping:
            mapping["upline2_name"] = h
            last_person_role = "upline2_name"
        elif "penalty" in low and "late_penalty" not in mapping:
            mapping["late_penalty"] = h
        elif ("d&d" in low or "levy" in low or "inf" in low) and "levy_dd_inf" not in mapping:
            mapping["levy_dd_inf"] = h
    return mapping


def _find_header_row(rows: list[list[Any]]) -> tuple[int, list[str]]:
    """Scan up to the first 10 rows to locate the true header row."""
    best_idx = 0
    best_score = -1
    best_headers: list[str] = []
    for idx, row in enumerate(rows[:10]):
        cleaned = [_clean_header(c) for c in row]
        non_empty = [c for c in cleaned if c]
        if len(non_empty) < 2:
            continue
        score = 0
        for cell in non_empty:
            low = cell.lower()
            if low in _EXACT_ALIASES or any(k in low for k in ("name", "phone", "email", "price", "paid", "balance", "sqm", "realtor")):
                score += 2
            else:
                score += 1
        if score > best_score:
            best_score = score
            best_idx = idx
            best_headers = cleaned
    if not best_headers and rows:
        best_headers = [_clean_header(c) for c in rows[0]]
    return best_idx, best_headers


def parse_spreadsheet_bytes(raw: bytes, filename: str) -> dict[str, dict[str, Any]]:
    """Parse .xlsx/.xlsm or .csv into {sheet_name: {headers, rows, header_row_index}}."""
    lower = (filename or "").lower()
    sheets: dict[str, dict[str, Any]] = {}

    if lower.endswith(".csv"):
        text = raw.decode("utf-8-sig", errors="replace")
        raw_rows = list(csv.reader(io.StringIO(text)))
        hdr_idx, headers = _find_header_row(raw_rows)
        data_rows = []
        for r in raw_rows[hdr_idx + 1:]:
            if not any(str(c or "").strip() for c in r):
                continue
            row_dict = {
                headers[i]: r[i] if i < len(r) else None
                for i in range(len(headers))
                if headers[i]
            }
            data_rows.append(row_dict)
        sheets["CSV Sheet"] = {"headers": [h for h in headers if h], "rows": data_rows}
        return sheets

    wb = openpyxl.load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
    try:
        for sheet_name in wb.sheetnames:
            ws = wb[sheet_name]
            raw_rows = [list(r) for r in ws.iter_rows(values_only=True)]
            if not raw_rows:
                sheets[sheet_name] = {"headers": [], "rows": []}
                continue
            hdr_idx, headers = _find_header_row(raw_rows)
            # Disambiguate duplicate header names cleanly if any
            seen: dict[str, int] = {}
            unique_headers: list[str] = []
            for h in headers:
                if not h:
                    unique_headers.append("")
                    continue
                cnt = seen.get(h, 0) + 1
                seen[h] = cnt
                unique_headers.append(h if cnt == 1 else f"{h} ({cnt})")

            data_rows = []
            for r in raw_rows[hdr_idx + 1:]:
                if not any(c is not None and str(c).strip() != "" for c in r):
                    continue
                row_dict = {
                    unique_headers[i]: r[i] if i < len(r) else None
                    for i in range(len(unique_headers))
                    if unique_headers[i]
                }
                data_rows.append(row_dict)
            sheets[sheet_name] = {
                "headers": [h for h in unique_headers if h],
                "rows": data_rows,
            }
    finally:
        wb.close()
    return sheets


def extract_pct_value(cell_val: Any, source_header: Optional[str]) -> Optional[float]:
    """Extract a percentage (0-100) from cell if <=100 or from a header like '10%' / '3%' / '2%'."""
    header_pct = _is_pct_header(source_header or "")
    if cell_val is not None and str(cell_val).strip() != "":
        s = str(cell_val).strip()
        if s.endswith("%"):
            p = parse_numeric(s)
            if 0 <= p <= 100:
                return p
        num = parse_numeric(cell_val)
        if 0 < num <= 1.0 and header_pct is None:
            return round(num * 100.0, 2)
        if 0 <= num <= 50 and header_pct is None:
            return round(num, 2)
    return header_pct
