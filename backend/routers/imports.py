import json
import re
import secrets
from typing import Any, Optional
from uuid import UUID
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.audit import log_audit
from core.branding import get_brand_settings
from core.commissions import create_commissions_for_payment, resolve_estate_commission_tiers
from core.database import get_db
from core.payment_plans import SUPPORTED_FREQUENCIES, generate_installment_schedule, parse_flexible_date
from core.rate_limit import limit_upload
from core.security import require_permission
from core.sheet_importer import (
    CANONICAL_FIELDS,
    auto_map_headers,
    extract_pct_value,
    parse_date_cell,
    parse_numeric,
    parse_spreadsheet_bytes,
)
from core.ws_hub import plot_ws_manager
from models.all import (
    Client,
    ClientStatus,
    CrmSetting,
    Estate,
    ExternalReferrer,
    Payment,
    PaymentStatus,
    Plot,
    PlotInstallment,
    PlotStatus,
    ServicePayment,
    User,
)

router = APIRouter()

IMPORT_PERM = require_permission(
    "can_manage_estates", "can_manage_clients", "approve_payments", "admin_manager", "director"
)
MAX_SHEET_BYTES = 10 * 1024 * 1024
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


class ImportPresetCreate(BaseModel):
    name: str
    workbook_mode: str = "one_estate_month_tabs"
    import_mode: str = "migration"
    payment_frequency: str = "monthly"
    column_map: dict[str, str]


@router.get("/presets")
async def list_import_presets(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(IMPORT_PERM),
):
    row = (await db.execute(select(CrmSetting).where(CrmSetting.key == "import_presets"))).scalars().first()
    presets = row.value.get("items", []) if row and isinstance(row.value, dict) else []
    return {
        "fields": [{"key": k, "label": lbl} for k, lbl in CANONICAL_FIELDS],
        "presets": presets,
    }


@router.post("/presets")
async def save_import_preset(
    payload: ImportPresetCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(IMPORT_PERM),
):
    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Preset name is required.")
    row = (await db.execute(select(CrmSetting).where(CrmSetting.key == "import_presets"))).scalars().first()
    items = list(row.value.get("items", [])) if row and isinstance(row.value, dict) else []
    items = [p for p in items if str(p.get("name", "")).lower() != clean_name.lower()]
    items.append(payload.model_dump())
    if row:
        row.value = {"items": items}
    else:
        db.add(CrmSetting(key="import_presets", value={"items": items}))
    await log_audit(db, current_user, "IMPORT_PRESET_SAVED", "import_preset", None, {"name": clean_name})
    await db.commit()
    return {"presets": items}


def _safe_parse_sheet_upload(filename: str, raw: bytes) -> dict[str, dict[str, Any]]:
    lower = (filename or "").lower()
    if not (lower.endswith(".xlsx") or lower.endswith(".xlsm") or lower.endswith(".csv")):
        raise HTTPException(status_code=400, detail="Unsupported file type. Upload an .xlsx, .xlsm, or .csv spreadsheet.")
    if len(raw) == 0 or len(raw) > MAX_SHEET_BYTES:
        raise HTTPException(status_code=400, detail="Spreadsheet must be between 1 byte and 10 MB.")
    try:
        return parse_spreadsheet_bytes(raw, filename)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not read spreadsheet: {str(exc)[:180]}") from exc


def _normalize_row(
    raw_row: dict[str, Any],
    column_map: dict[str, str],
    sheet_name: str,
    row_idx: int,
) -> Optional[dict[str, Any]]:
    def get_raw(field: str) -> Any:
        hdr = column_map.get(field)
        return raw_row.get(hdr) if hdr else None

    full_name = str(get_raw("full_name") or "").strip()
    if not full_name:
        return None
    if full_name.lower() in {"total", "totals", "grand total", "sub total", "summary"}:
        return None

    reg_no = str(get_raw("allocation_ref") or "").strip() or None
    plot_number = str(get_raw("plot_number") or "").strip() or None
    estate_col_val = str(get_raw("estate_name") or "").strip() or None
    email_raw = str(get_raw("email") or "").strip().lower()
    phone_raw = str(get_raw("phone") or "").strip() or None
    address_raw = str(get_raw("address") or "").strip() or None

    size_sqm = parse_numeric(get_raw("size_sqm")) or 500.0
    price = parse_numeric(get_raw("price"))
    paid_bf = parse_numeric(get_raw("total_paid_bf"))
    paid_mtd = parse_numeric(get_raw("paid_mtd"))
    paid_td = parse_numeric(get_raw("total_paid_td"))
    balance_left = parse_numeric(get_raw("balance_left"))
    levy = parse_numeric(get_raw("levy_dd_inf"))
    penalty = parse_numeric(get_raw("late_penalty"))

    start_date = parse_date_cell(get_raw("start_date"))
    end_date = parse_date_cell(get_raw("end_date"))
    plan_months_num = int(parse_numeric(get_raw("plan_months"))) or None

    realtor_name = str(get_raw("realtor_name") or "").strip() or None
    upline1_name = str(get_raw("upline1_name") or "").strip() or None
    upline2_name = str(get_raw("upline2_name") or "").strip() or None
    realtor_pct = extract_pct_value(get_raw("realtor_pct"), column_map.get("realtor_pct"))
    upline1_pct = extract_pct_value(get_raw("upline1_pct"), column_map.get("upline1_pct"))
    upline2_pct = extract_pct_value(get_raw("upline2_pct"), column_map.get("upline2_pct"))

    baseline_paid = paid_td if paid_td > 0 else round(paid_bf + paid_mtd, 2)
    if price <= 0 and (baseline_paid > 0 or balance_left > 0):
        price = round(baseline_paid + balance_left, 2)

    computed_balance = (
        balance_left
        if column_map.get("balance_left") and get_raw("balance_left") is not None and str(get_raw("balance_left")).strip() != ""
        else max(0.0, round(price + penalty - baseline_paid, 2))
    )

    return {
        "sheet": sheet_name,
        "row_num": row_idx,
        "full_name": full_name,
        "allocation_ref": reg_no,
        "plot_number": plot_number,
        "estate_col_name": estate_col_val,
        "email": email_raw if ("@" in email_raw and "." in email_raw) else None,
        "phone": phone_raw,
        "address": address_raw,
        "size_sqm": max(1.0, float(size_sqm)),
        "price": max(0.0, float(price)),
        "paid_bf": max(0.0, float(paid_bf)),
        "paid_mtd": max(0.0, float(paid_mtd)),
        "paid_td": max(0.0, float(baseline_paid)),
        "balance_left": max(0.0, float(computed_balance)),
        "levy_dd_inf": max(0.0, float(levy)),
        "late_penalty": max(0.0, float(penalty)),
        "start_date": start_date,
        "end_date": end_date,
        "plan_months": plan_months_num,
        "realtor_name": realtor_name,
        "realtor_pct": realtor_pct,
        "upline1_name": upline1_name,
        "upline1_pct": upline1_pct,
        "upline2_name": upline2_name,
        "upline2_pct": upline2_pct,
    }


@router.post("/inspect", dependencies=[Depends(limit_upload)])
async def inspect_spreadsheet(
    file: UploadFile = File(...),
    selected_sheets_json: str = Form("[]"),
    column_map_json: str = Form("{}"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(IMPORT_PERM),
):
    """Parse workbook tabs, auto-detect header mappings, and preview match status before committing."""
    raw = await file.read()
    sheets = _safe_parse_sheet_upload(file.filename or "upload.xlsx", raw)
    sheet_names = list(sheets.keys())
    try:
        requested_sheets = json.loads(selected_sheets_json or "[]")
    except Exception:
        requested_sheets = []
    active_sheets = [s for s in requested_sheets if s in sheets] or (sheet_names[:1] if sheet_names else [])

    try:
        override_map: dict[str, str] = json.loads(column_map_json or "{}")
    except Exception:
        override_map = {}

    primary_sheet = active_sheets[0] if active_sheets else None
    all_headers = sheets[primary_sheet]["headers"] if primary_sheet else []
    detected_map = auto_map_headers(all_headers)
    effective_map = {**detected_map, **{k: v for k, v in override_map.items() if v}}

    existing_clients = (await db.execute(select(Client))).scalars().all()
    existing_plots = (await db.execute(select(Plot))).scalars().all()
    by_email = {c.email.lower(): c for c in existing_clients if c.email}
    by_ref = {p.allocation_ref.upper(): p for p in existing_plots if p.allocation_ref}

    preview_rows = []
    total_rows = 0
    for sname in active_sheets:
        for idx, raw_row in enumerate(sheets[sname]["rows"], start=1):
            norm = _normalize_row(raw_row, effective_map, sname, idx)
            if not norm:
                continue
            total_rows += 1
            if len(preview_rows) < 30:
                matched_by = "new"
                if norm["allocation_ref"] and norm["allocation_ref"].upper() in by_ref:
                    matched_by = "reg_no"
                elif norm["email"] and norm["email"] in by_email:
                    matched_by = "email"
                else:
                    name_low = norm["full_name"].lower()
                    if any(c.full_name.strip().lower() == name_low for c in existing_clients):
                        matched_by = "name"
                preview_rows.append({
                    **norm,
                    "matched_by": matched_by,
                    "email_synthesized": norm["email"] is None,
                })

    return {
        "filename": file.filename,
        "sheets": [
            {"name": s, "row_count": len(sheets[s]["rows"]), "headers": sheets[s]["headers"]}
            for s in sheet_names
        ],
        "selected_sheets": active_sheets,
        "headers": all_headers,
        "column_map": effective_map,
        "total_detected_rows": total_rows,
        "preview": preview_rows,
    }


def _clean_ref_code_seed(name: str, prefix: str, taken: set[str]) -> str:
    slug = re.sub(r"[^A-Z0-9]", "", name.upper())[:4] or "REF"
    for _ in range(30):
        suf = "".join(secrets.choice(CODE_ALPHABET) for _ in range(4))
        code = f"{prefix}-{slug}{suf}"
        if code not in taken:
            taken.add(code)
            return code
    return f"{prefix}-{secrets.token_hex(3).upper()}"


@router.post("/commit", dependencies=[Depends(limit_upload)])
async def commit_spreadsheet_import(
    file: UploadFile = File(...),
    workbook_mode: str = Form("one_estate_month_tabs"),  # one_estate_month_tabs | month_workbook_estate_tabs | mixed_single_sheet
    import_mode: str = Form("migration"),  # migration | monthly_sync
    payment_frequency: str = Form("monthly"),
    default_estate_id: Optional[str] = Form(None),
    default_estate_name: Optional[str] = Form(None),
    selected_sheets_json: str = Form("[]"),
    sheet_estate_map_json: str = Form("{}"),
    column_map_json: str = Form("{}"),
    auto_create_referrers: bool = Form(True),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(IMPORT_PERM),
):
    """Commit normalized spreadsheet rows cleanly into Estates, Plots, Clients, Payments, Installments, and Multi-Tier AgentPay."""
    if import_mode not in {"migration", "monthly_sync"}:
        raise HTTPException(status_code=400, detail="import_mode must be 'migration' or 'monthly_sync'.")
    freq = (payment_frequency or "monthly").lower()
    if freq not in SUPPORTED_FREQUENCIES:
        freq = "monthly"

    raw = await file.read()
    sheets = _safe_parse_sheet_upload(file.filename or "upload.xlsx", raw)
    sheet_names = list(sheets.keys())

    try:
        req_sheets = json.loads(selected_sheets_json or "[]")
        sheet_estate_map: dict[str, str] = json.loads(sheet_estate_map_json or "{}")
        column_map: dict[str, str] = json.loads(column_map_json or "{}")
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid JSON mapping configuration.") from exc

    active_sheets = [s for s in req_sheets if s in sheets] or (sheet_names[:1] if sheet_names else [])
    if not active_sheets:
        raise HTTPException(status_code=400, detail="No valid worksheet tabs selected.")

    brand = await get_brand_settings(db)
    ref_prefix = brand.get("referral_prefix") or "DRS"

    estates_list = (await db.execute(select(Estate))).scalars().all()
    estates_by_id = {str(e.id): e for e in estates_list}
    estates_by_name = {e.name.strip().lower(): e for e in estates_list}

    clients_list = (await db.execute(select(Client))).scalars().all()
    clients_by_email = {c.email.lower(): c for c in clients_list if c.email}
    clients_by_name = {c.full_name.strip().lower(): c for c in clients_list}

    plots_list = (await db.execute(select(Plot).options(selectinload(Plot.payments)))).scalars().all()
    plots_by_ref = {(str(p.estate_id), p.allocation_ref.upper()): p for p in plots_list if p.allocation_ref}
    plots_by_num = {(str(p.estate_id), p.plot_number.upper()): p for p in plots_list if p.plot_number}
    plots_by_client_estate = {(str(p.estate_id), str(p.client_id)): p for p in plots_list if p.client_id}

    users_list = (await db.execute(select(User))).scalars().all()
    staff_by_name = {u.full_name.strip().lower(): u for u in users_list}
    staff_by_code = {u.referral_code.upper(): u for u in users_list if u.referral_code}

    ext_list = (await db.execute(select(ExternalReferrer))).scalars().all()
    ext_by_name = {r.full_name.strip().lower(): r for r in ext_list}
    ext_by_code = {r.referral_code.upper(): r for r in ext_list if r.referral_code}
    taken_codes = set(staff_by_code.keys()) | set(ext_by_code.keys())

    async def resolve_estate(sname: str, row_estate_name: Optional[str]) -> Estate:
        if workbook_mode == "mixed_single_sheet" and row_estate_name:
            key = row_estate_name.strip().lower()
            if key in estates_by_name:
                return estates_by_name[key]
            new_e = Estate(name=row_estate_name.strip(), total_land_size_sqm=0.0, size_unit="SQM")
            db.add(new_e)
            await db.flush()
            estates_by_id[str(new_e.id)] = new_e
            estates_by_name[key] = new_e
            return new_e

        mapped_target = sheet_estate_map.get(sname) if workbook_mode == "month_workbook_estate_tabs" else default_estate_id
        if mapped_target and mapped_target in estates_by_id:
            return estates_by_id[mapped_target]

        fallback_name = (
            (default_estate_name or "").strip()
            if workbook_mode == "one_estate_month_tabs"
            else (mapped_target or sname).strip()
        ) or "Imported Estate"
        key = fallback_name.lower()
        if key in estates_by_name:
            return estates_by_name[key]
        new_e = Estate(name=fallback_name, total_land_size_sqm=0.0, size_unit="SQM")
        db.add(new_e)
        await db.flush()
        estates_by_id[str(new_e.id)] = new_e
        estates_by_name[key] = new_e
        return new_e

    async def resolve_referrer(name_or_code: Optional[str]) -> tuple[Optional[User], Optional[ExternalReferrer]]:
        clean = (name_or_code or "").strip()
        if not clean:
            return None, None
        up = clean.upper()
        low = clean.lower()
        if up in staff_by_code:
            return staff_by_code[up], None
        if low in staff_by_name:
            return staff_by_name[low], None
        if up in ext_by_code:
            return None, ext_by_code[up]
        if low in ext_by_name:
            return None, ext_by_name[low]
        if not auto_create_referrers:
            return None, None
        code = _clean_ref_code_seed(clean, ref_prefix, taken_codes)
        slug_email = re.sub(r"[^a-z0-9]+", ".", low).strip(".") or "referrer"
        ext = ExternalReferrer(
            full_name=clean,
            email=f"{slug_email}.{code.lower()}@referrer.local",
            referral_code=code,
            notes="Auto-created during spreadsheet import",
            created_by_id=current_user.id,
        )
        db.add(ext)
        await db.flush()
        ext_by_name[low] = ext
        ext_by_code[code] = ext
        return None, ext

    created_clients = 0
    matched_clients = 0
    created_plots = 0
    payments_recorded = 0
    commissions_logged = 0
    installments_created = 0
    levies_logged = 0
    auto_seq: dict[str, int] = {}

    for sname in active_sheets:
        sheet_data = sheets[sname]
        eff_map = {**auto_map_headers(sheet_data["headers"]), **{k: v for k, v in column_map.items() if v}}
        for idx, raw_row in enumerate(sheet_data["rows"], start=1):
            norm = _normalize_row(raw_row, eff_map, sname, idx)
            if not norm:
                continue
            estate = await resolve_estate(sname, norm["estate_col_name"])
            est_id_str = str(estate.id)

            # Match plot by Reg. No or Plot #
            existing_plot: Optional[Plot] = None
            if norm["allocation_ref"] and (est_id_str, norm["allocation_ref"].upper()) in plots_by_ref:
                existing_plot = plots_by_ref[(est_id_str, norm["allocation_ref"].upper())]
            elif norm["plot_number"] and (est_id_str, norm["plot_number"].upper()) in plots_by_num:
                existing_plot = plots_by_num[(est_id_str, norm["plot_number"].upper())]

            # Match client
            client: Optional[Client] = None
            if norm["email"] and norm["email"] in clients_by_email:
                client = clients_by_email[norm["email"]]
            elif existing_plot and existing_plot.client_id:
                client = next((c for c in clients_by_name.values() if c.id == existing_plot.client_id), None)
            elif norm["full_name"].lower() in clients_by_name:
                client = clients_by_name[norm["full_name"].lower()]

            t1_u, t1_ext = await resolve_referrer(norm["realtor_name"])
            t2_u, t2_ext = await resolve_referrer(norm["upline1_name"])
            t3_u, t3_ext = await resolve_referrer(norm["upline2_name"])

            if not client:
                synth_email = norm["email"] or f"migrated.{secrets.token_hex(4)}@placeholder.local"
                while synth_email in clients_by_email:
                    synth_email = f"migrated.{secrets.token_hex(5)}@placeholder.local"
                client = Client(
                    full_name=norm["full_name"],
                    email=synth_email,
                    phone=norm["phone"],
                    address=norm["address"],
                    estate_id=estate.id,
                    referred_by_id=t1_u.id if t1_u else None,
                    external_referrer_id=t1_ext.id if t1_ext else None,
                    referred_by_text=norm["realtor_name"] if (norm["realtor_name"] and not t1_u and not t1_ext) else None,
                    status=ClientStatus.VERIFIED if norm["paid_td"] > 0 else ClientStatus.REGISTERED,
                )
                db.add(client)
                await db.flush()
                clients_by_email[client.email.lower()] = client
                clients_by_name[client.full_name.lower()] = client
                created_clients += 1
            else:
                matched_clients += 1
                if not client.estate_id:
                    client.estate_id = estate.id
                if not client.phone and norm["phone"]:
                    client.phone = norm["phone"]
                if not client.address and norm["address"]:
                    client.address = norm["address"]
                if not client.referred_by_id and t1_u:
                    client.referred_by_id = t1_u.id
                if not client.external_referrer_id and t1_ext:
                    client.external_referrer_id = t1_ext.id

            plot = existing_plot or plots_by_client_estate.get((est_id_str, str(client.id)))
            if not plot:
                plot_num = norm["plot_number"] or norm["allocation_ref"]
                if not plot_num:
                    auto_seq[est_id_str] = auto_seq.get(est_id_str, len(plots_by_num)) + 1
                    plot_num = f"MIG-{auto_seq[est_id_str]:03d}"
                while (est_id_str, plot_num.upper()) in plots_by_num:
                    auto_seq[est_id_str] = auto_seq.get(est_id_str, 1) + 1
                    plot_num = f"{plot_num}-{auto_seq[est_id_str]}"
                rate = round(norm["price"] / norm["size_sqm"], 2) if norm["size_sqm"] > 0 else 0.0
                plot = Plot(
                    estate_id=estate.id,
                    plot_number=plot_num,
                    allocation_ref=norm["allocation_ref"],
                    svg_id=plot_num,
                    size_sqm=norm["size_sqm"],
                    rate_per_sqm=rate,
                    total_price=norm["price"],
                    interest=norm["late_penalty"] if import_mode == "migration" else 0.0,
                    client_id=client.id,
                    status=PlotStatus.SOLD if (norm["balance_left"] <= 0 and norm["paid_td"] > 0) else PlotStatus.RESERVED,
                )
                db.add(plot)
                await db.flush()
                plots_by_num[(est_id_str, plot.plot_number.upper())] = plot
                if plot.allocation_ref:
                    plots_by_ref[(est_id_str, plot.allocation_ref.upper())] = plot
                plots_by_client_estate[(est_id_str, str(client.id))] = plot
                created_plots += 1
            else:
                plot.client_id = client.id
                if norm["allocation_ref"] and not plot.allocation_ref:
                    plot.allocation_ref = norm["allocation_ref"]
                if norm["price"] > 0 and plot.total_price == 0:
                    plot.total_price = norm["price"]
                if import_mode == "migration" and norm["late_penalty"] > 0:
                    plot.interest = norm["late_penalty"]
                elif import_mode == "monthly_sync" and norm["late_penalty"] > (plot.interest or 0.0):
                    plot.interest = norm["late_penalty"]

            pay_amount = norm["paid_td"] if import_mode == "migration" else norm["paid_mtd"]
            if pay_amount > 0:
                p_row = Payment(
                    plot_id=plot.id,
                    client_id=client.id,
                    user_id=current_user.id,
                    amount=pay_amount,
                    payment_method="Spreadsheet Import",
                    bank_description=(
                        f"Migration Baseline ({sname})"
                        if import_mode == "migration"
                        else f"Monthly Sheet Sync ({sname})"
                    ),
                    payment_date=parse_flexible_date(norm["start_date"]).isoformat()
                    if (norm["start_date"] and parse_flexible_date(norm["start_date"]))
                    else None,
                    status=PaymentStatus.APPROVED,
                    verified_by_admin_id=current_user.id,
                )
                db.add(p_row)
                await db.flush()
                payments_recorded += 1
                client.status = ClientStatus.VERIFIED

                # Build explicit tier recipients if sheet specifies any realtor/upline/percentages
                estate_tiers = resolve_estate_commission_tiers(estate, brand)
                tier_pct_by_num = {t["tier"]: float(t["pct"]) for t in estate_tiers}
                explicit_comms = []
                for tier_num, u_obj, ext_obj, sheet_pct, default_lbl in [
                    (1, t1_u, t1_ext, norm["realtor_pct"], "Realtor"),
                    (2, t2_u, t2_ext, norm["upline1_pct"], "Upline 1"),
                    (3, t3_u, t3_ext, norm["upline2_pct"], "Upline 2"),
                ]:
                    if not u_obj and not ext_obj:
                        continue
                    pct_val = sheet_pct if sheet_pct is not None else tier_pct_by_num.get(tier_num, 0.0)
                    if pct_val and pct_val > 0:
                        explicit_comms.append({
                            "tier": tier_num,
                            "label": default_lbl,
                            "pct": pct_val,
                            "agent_id": u_obj.id if u_obj else None,
                            "external_referrer_id": ext_obj.id if ext_obj else None,
                            "name": u_obj.full_name if u_obj else ext_obj.full_name,
                        })

                added_comms = await create_commissions_for_payment(
                    db,
                    payment=p_row,
                    client=client,
                    estate=estate,
                    brand_settings=brand,
                    explicit_recipients=explicit_comms or None,
                )
                commissions_logged += len(added_comms)

            if import_mode == "migration":
                if norm["levy_dd_inf"] > 0:
                    db.add(
                        ServicePayment(
                            client_id=client.id,
                            estate_id=estate.id,
                            plot_id=plot.id,
                            service_type="D&D / Infrastructure Levy",
                            amount=norm["levy_dd_inf"],
                            payment_method="Spreadsheet Import",
                            notes=f"Imported from {sname}",
                            status="recorded",
                        )
                    )
                    levies_logged += 1

                if norm["balance_left"] > 0 and freq != "outright":
                    sched = generate_installment_schedule(
                        net_total=norm["price"] + norm["late_penalty"],
                        remaining_balance=norm["balance_left"],
                        frequency=freq,
                        start_date_str=norm["start_date"],
                        duration_months=norm["plan_months"],
                        end_date_str=norm["end_date"],
                    )
                    for item in sched:
                        db.add(
                            PlotInstallment(
                                plot_id=plot.id,
                                client_id=client.id,
                                due_date=item["due_date"],
                                percentage=item["percentage"],
                                amount_due=item["amount_due"],
                                is_paid=False,
                            )
                        )
                        installments_created += 1

            plot.status = PlotStatus.SOLD if (norm["balance_left"] <= 0 and norm["paid_td"] > 0) else PlotStatus.RESERVED

    # Sync total land sizes across touched estates
    for e in estates_by_id.values():
        sizes = [r[0] for r in (await db.execute(select(Plot.size_sqm).where(Plot.estate_id == e.id))).all()]
        if sizes:
            e.total_land_size_sqm = round(sum(s or 0.0 for s in sizes), 2)
            e.size_unit = "SQM"

    await log_audit(
        db,
        current_user,
        "SPREADSHEET_IMPORTED",
        "import",
        None,
        {
            "filename": file.filename,
            "import_mode": import_mode,
            "created_clients": created_clients,
            "matched_clients": matched_clients,
            "created_plots": created_plots,
            "payments_recorded": payments_recorded,
            "commissions_logged": commissions_logged,
        },
    )
    await db.commit()
    await plot_ws_manager.broadcast_plot_update(event="spreadsheet_imported")

    return {
        "import_mode": import_mode,
        "created_clients": created_clients,
        "matched_clients": matched_clients,
        "created_plots": created_plots,
        "payments_recorded": payments_recorded,
        "commissions_logged": commissions_logged,
        "installments_created": installments_created,
        "levies_logged": levies_logged,
    }
