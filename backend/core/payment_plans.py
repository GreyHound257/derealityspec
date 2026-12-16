import calendar
from datetime import date, datetime, timedelta
from typing import Optional

SUPPORTED_FREQUENCIES = {
    "outright",
    "weekly",
    "biweekly",
    "monthly",
    "bimonthly",
    "quarterly",
    "yearly",
    "custom",
}


def parse_flexible_date(val: Optional[str]) -> Optional[date]:
    """Parse YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY, DD-MM-YYYY, or ISO datetime strings cleanly."""
    if not val:
        return None
    s = str(val).strip()
    if not s:
        return None
    for fmt in (
        "%Y-%m-%d",
        "%d/%m/%Y",
        "%m/%d/%Y",
        "%d-%m-%Y",
        "%Y/%m/%d",
        "%d %b %Y",
        "%d %B %Y",
    ):
        try:
            return datetime.strptime(s[:24], fmt).date()
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).date()
    except ValueError:
        return None


def _add_months(anchor: date, months: int) -> date:
    total_months = (anchor.year * 12 + (anchor.month - 1)) + months
    year = total_months // 12
    month = (total_months % 12) + 1
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(anchor.day, last_day))


def advance_due_date(start: date, frequency: str, step_index: int) -> date:
    """Compute the due date for step_index (1-based) given a plan frequency."""
    freq = (frequency or "monthly").lower()
    if freq == "weekly":
        return start + timedelta(days=7 * step_index)
    if freq == "biweekly":
        return start + timedelta(days=14 * step_index)
    if freq == "bimonthly":
        return _add_months(start, 2 * step_index)
    if freq == "quarterly":
        return _add_months(start, 3 * step_index)
    if freq == "yearly":
        return _add_months(start, 12 * step_index)
    return _add_months(start, step_index)


def estimate_installment_count(
    frequency: str,
    duration_months: Optional[int] = None,
    start_dt: Optional[date] = None,
    end_dt: Optional[date] = None,
    count_override: Optional[int] = None,
) -> int:
    """Determine number of installments from frequency + duration_months or start/end dates."""
    if count_override and count_override > 0:
        return min(360, max(1, int(count_override)))

    freq = (frequency or "monthly").lower()
    if freq == "outright":
        return 1

    months = duration_months
    if (not months or months <= 0) and start_dt and end_dt and end_dt > start_dt:
        days = (end_dt - start_dt).days
        if freq == "weekly":
            return min(360, max(1, round(days / 7)))
        if freq == "biweekly":
            return min(360, max(1, round(days / 14)))
        months = max(1, round(days / 30.4375))

    months = max(1, min(240, int(months or 6)))
    if freq == "weekly":
        return min(360, max(1, round((months * 52) / 12)))
    if freq == "biweekly":
        return min(360, max(1, round((months * 26) / 12)))
    if freq == "bimonthly":
        return max(1, (months + 1) // 2)
    if freq == "quarterly":
        return max(1, (months + 2) // 3)
    if freq == "yearly":
        return max(1, (months + 11) // 12)
    return months


def generate_installment_schedule(
    net_total: float,
    remaining_balance: float,
    frequency: str,
    start_date_str: Optional[str] = None,
    duration_months: Optional[int] = None,
    end_date_str: Optional[str] = None,
    count_override: Optional[int] = None,
) -> list[dict]:
    """Generate balanced PlotInstallment records whose sum equals remaining_balance."""
    if remaining_balance <= 0:
        return []

    start_dt = parse_flexible_date(start_date_str) or date.today()
    end_dt = parse_flexible_date(end_date_str)
    count = estimate_installment_count(
        frequency=frequency,
        duration_months=duration_months,
        start_dt=start_dt,
        end_dt=end_dt,
        count_override=count_override,
    )

    per_amount = round(remaining_balance / count, 2)
    base_pct = round(((remaining_balance / net_total) * 100.0 / count), 2) if net_total > 0 else round(100.0 / count, 2)
    rows: list[dict] = []
    allocated = 0.0

    for idx in range(1, count + 1):
        due_dt = end_dt if (count == 1 and end_dt) else advance_due_date(start_dt, frequency, idx)
        if idx == count:
            amt = round(max(0.01, remaining_balance - allocated), 2)
        else:
            amt = per_amount
            allocated = round(allocated + amt, 2)
        pct = max(0.01, min(100.0, base_pct))
        rows.append({
            "due_date": due_dt.isoformat(),
            "percentage": pct,
            "amount_due": amt,
        })
    return rows
