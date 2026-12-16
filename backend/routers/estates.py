import re
import uuid as _uuid
import defusedxml.ElementTree as ET
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import delete, update as sql_update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import defer, selectinload
from core.audit import log_audit
from core.commissions import normalize_commission_tiers
from core.config import UPLOAD_DIR
from core.database import get_db
from core.gdrive import try_upload_bytes_to_drive
from core.rate_limit import limit_upload
from core.security import get_current_user, has_permission, require_permission
from core.svg_tools import digitize_raster_to_svg, minify_svg
from core.uploads import MAX_IMAGE_BYTES, MAX_SVG_BYTES, generate_server_filename, validate_upload
from core.ws_hub import plot_ws_manager
from models.all import (
    AgentPay,
    Client,
    Estate,
    EstatePrototype,
    EventCampaign,
    Payment,
    PaymentStatus,
    Plot,
    PlotInstallment,
    PlotStatus,
    ServicePayment,
    User,
)
from schemas.estates import (
    BulkPlotsCreate,
    EstateCreate,
    EstateResponse,
    EstateUpdate,
    PlotCreate,
    PlotResponse,
    PlotStatusUpdate,
    PlotUpdate,
    PrototypeCreate,
    PrototypeResponse,
    PrototypeUpdate,
)
from typing import List
from uuid import UUID

router = APIRouter()

ESTATE_WRITE_PERM = require_permission("can_manage_estates", "admin_manager", "director")
PRICE_WRITE_PERMS = ("change_plot_price", "approve_payments", "payment_authorization", "admin_manager", "director")
FINANCE_ESTATE_READ_PERMS = ("can_manage_estates", "approve_payments", "payment_authorization", "accountant", "admin_manager", "director")


def _serialize_estate(estate: Estate) -> EstateResponse:
    plots = estate.plots or []
    computed_land_size = (
        round(sum((p.size_sqm or 0.0) for p in plots), 2)
        if plots
        else (estate.total_land_size_sqm or 0.0)
    )
    return EstateResponse(
        id=estate.id,
        name=estate.name,
        total_land_size_sqm=computed_land_size,
        size_unit="SQM" if plots else estate.size_unit,
        title_document=estate.title_document,
        location=estate.location,
        description=estate.description,
        detailed_address=estate.detailed_address,
        made_for=estate.made_for,
        features=estate.features,
        image_url=estate.image_url,
        svg_master_plan=estate.svg_master_plan,
        is_public=estate.is_public,
        status=estate.status,
        commission_tiers_json=estate.commission_tiers_json,
        created_at=estate.created_at,
        total_plots=len(plots),
        available_plots=sum(1 for p in plots if p.status == PlotStatus.AVAILABLE),
        sold_plots=sum(1 for p in plots if p.status == PlotStatus.SOLD),
    )


def _serialize_plot(plot: Plot) -> PlotResponse:
    return PlotResponse(
        id=plot.id,
        estate_id=plot.estate_id,
        prototype_id=plot.prototype_id,
        plot_number=plot.plot_number,
        allocation_ref=plot.allocation_ref,
        street_name=plot.street_name,
        svg_id=plot.svg_id,
        size_sqm=plot.size_sqm,
        rate_per_sqm=plot.rate_per_sqm,
        total_price=plot.total_price,
        discount=plot.discount,
        interest=plot.interest,
        markup=plot.markup,
        client_id=plot.client_id,
        client_name=plot.client.full_name if plot.client else None,
        prototype_name=plot.prototype.name if plot.prototype else None,
        status=plot.status.value,
    )


# ─── Public Estates Endpoint (no map/client exposure) ─────────────────────────

@router.get("/public")
async def list_public_estates(db: AsyncSession = Depends(get_db)):
    """Public estate showcase data for marketing site and registration page (never exposes plot maps or client info)."""
    result = await db.execute(
        select(Estate)
        .options(selectinload(Estate.plots), selectinload(Estate.prototypes))
        .where(Estate.is_public == True)
        .order_by(Estate.created_at.desc())
    )
    estates = result.scalars().all()
    items = []
    for e in estates:
        plots = e.plots or []
        available = [p for p in plots if p.status == PlotStatus.AVAILABLE]
        min_price = min((p.total_price for p in plots if (p.total_price or 0) > 0), default=0)
        computed_land_size = (
            round(sum((p.size_sqm or 0.0) for p in plots), 2)
            if plots
            else (e.total_land_size_sqm or 0.0)
        )
        size_map: dict[tuple[float, str], dict] = {}
        for proto in (e.prototypes or []):
            sz = float(proto.plot_size_sqm or 500)
            key = (sz, proto.name)
            size_map[key] = {
                "label": f"{proto.name} ({int(sz) if sz.is_integer() else sz} SQM)",
                "size_sqm": sz,
                "price": float(proto.base_price or 0),
            }
        for pl in available:
            sz = float(pl.size_sqm or 500)
            lbl = f"{int(sz) if sz.is_integer() else sz} SQM Plot"
            if not any(v["size_sqm"] == sz for v in size_map.values()):
                size_map[(sz, lbl)] = {
                    "label": lbl,
                    "size_sqm": sz,
                    "price": float(pl.total_price or 0),
                }

        items.append({
            "id": str(e.id),
            "name": e.name,
            "location": e.location,
            "total_land_size_sqm": computed_land_size,
            "size_unit": "SQM" if plots else e.size_unit,
            "title_document": e.title_document,
            "description": e.description,
            "made_for": e.made_for or [],
            "features": e.features or [],
            "image_url": e.image_url or "/images/estate-showcase.jpg",
            "total_plots": len(plots),
            "available_plots": len(available),
            "starting_price": min_price,
            "size_options": sorted(size_map.values(), key=lambda x: (x["size_sqm"], x["price"])),
        })
    return items


# ─── Estates Sales Summary Sheet ──────────────────────────────────────────────

@router.get("/summary/sales")
async def estates_sales_summary(
    include_rows: bool = Query(True),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Estate sales & receivables breakdown (row-level buyer/financials restricted to authorized staff)."""
    can_view_financials = has_permission(current_user, *FINANCE_ESTATE_READ_PERMS)
    if include_rows and not can_view_financials:
        raise HTTPException(status_code=403, detail="Insufficient permissions to view estate sales breakdown.")
    load_opts = [
        defer(Estate.svg_master_plan),
        defer(Estate.description),
    ]
    if include_rows:
        load_opts.extend([
            selectinload(Estate.plots).selectinload(Plot.client),
            selectinload(Estate.plots).selectinload(Plot.prototype),
            selectinload(Estate.plots).selectinload(Plot.payments),
        ])
    else:
        load_opts.append(selectinload(Estate.plots).selectinload(Plot.payments))

    result = await db.execute(
        select(Estate)
        .options(*load_opts)
        .order_by(Estate.created_at.desc())
    )
    estates = result.scalars().all()
    summary = []
    for e in estates:
        rows = []
        revenue_fully_paid = 0.0
        payables_partly_paid = 0.0
        recoverables_debts = 0.0
        sold_count = 0
        available_count = 0

        for idx, p in enumerate(sorted(e.plots, key=lambda x: x.plot_number), start=1):
            if p.status == PlotStatus.AVAILABLE:
                available_count += 1
            if p.status in (PlotStatus.SOLD, PlotStatus.RESERVED, PlotStatus.PENDING) and p.client_id:
                sold_count += 1
            net_sold = max(0.0, p.total_price - p.discount + p.interest + p.markup)
            paid = sum(
                pay.amount for pay in p.payments if pay.status == PaymentStatus.APPROVED
            )
            balance = max(0.0, net_sold - paid) if p.client_id else 0.0

            if p.client_id:
                if balance <= 0 and paid > 0:
                    revenue_fully_paid += paid
                elif paid > 0:
                    payables_partly_paid += paid
                    recoverables_debts += balance
                else:
                    recoverables_debts += net_sold

            if include_rows:
                rows.append({
                    "sn": idx,
                    "plot_id": str(p.id),
                    "prototype": p.prototype.name if p.prototype else f"{int(p.size_sqm)} SQM Plot",
                    "nickname": p.prototype.nickname if p.prototype else "PLOT",
                    "plot_number": p.plot_number,
                    "price_tag": p.total_price,
                    "sold_to": p.client.full_name if p.client else "",
                    "discount": p.discount,
                    "interest": p.interest,
                    "markup": p.markup,
                    "sold_amount": net_sold if p.client_id else 0.0,
                    "amount_paid": paid,
                    "balance": balance,
                    "status": p.status.value,
                })

        summary.append({
            "estate_id": str(e.id),
            "estate_name": e.name,
            "location": e.location or "",
            "total_plots": len(e.plots),
            "sold_plots": sold_count,
            "available_plots": available_count,
            "revenue_fully_paid": revenue_fully_paid if can_view_financials else 0.0,
            "payables_partly_paid": payables_partly_paid if can_view_financials else 0.0,
            "recoverables_debts": recoverables_debts if can_view_financials else 0.0,
            "rows": rows if can_view_financials else [],
        })
    return summary


# ─── Estates CRUD ─────────────────────────────────────────────────────────────

@router.get("/", response_model=List[EstateResponse])
async def list_estates(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Estate).options(selectinload(Estate.plots)).order_by(Estate.created_at.desc())
    )
    return [_serialize_estate(e) for e in result.scalars().all()]


@router.post("/", response_model=EstateResponse, status_code=status.HTTP_201_CREATED)
async def create_estate(
    estate: EstateCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(ESTATE_WRITE_PERM),
):
    payload_data = estate.model_dump()
    if payload_data.get("commission_tiers_json") is not None:
        payload_data["commission_tiers_json"] = normalize_commission_tiers(payload_data["commission_tiers_json"])
    new_estate = Estate(**payload_data)
    db.add(new_estate)
    await db.flush()
    await log_audit(db, current_user, "ESTATE_CREATED", "estate", new_estate.id, {"name": new_estate.name})
    await db.commit()
    await plot_ws_manager.broadcast_plot_update(estate_id=str(new_estate.id), event="estate_created")

    res = await db.execute(
        select(Estate).options(selectinload(Estate.plots)).where(Estate.id == new_estate.id)
    )
    return _serialize_estate(res.scalars().first())


@router.get("/{estate_id}", response_model=EstateResponse)
async def get_estate(
    estate_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Estate).options(selectinload(Estate.plots)).where(Estate.id == estate_id)
    )
    estate = result.scalars().first()
    if not estate:
        raise HTTPException(status_code=404, detail="Estate not found")
    return _serialize_estate(estate)


async def _sync_estate_land_size(db: AsyncSession, estate_id: UUID) -> None:
    """Keep estate.total_land_size_sqm equal to the sum of its plots' sizes."""
    sizes_res = await db.execute(select(Plot.size_sqm).where(Plot.estate_id == estate_id))
    sizes = [row[0] for row in sizes_res.all()]
    est_res = await db.execute(select(Estate).where(Estate.id == estate_id))
    estate = est_res.scalars().first()
    if estate:
        estate.total_land_size_sqm = round(sum(s or 0.0 for s in sizes), 2) if sizes else 0.0
        if sizes:
            estate.size_unit = "SQM"


async def _reload_estate(db: AsyncSession, estate_id: UUID) -> Estate:
    res = await db.execute(
        select(Estate)
        .options(selectinload(Estate.plots))
        .execution_options(populate_existing=True)
        .where(Estate.id == estate_id)
    )
    return res.scalars().first()


async def _reload_plot(db: AsyncSession, plot_id: UUID) -> Plot:
    res = await db.execute(
        select(Plot).options(selectinload(Plot.client), selectinload(Plot.prototype)).where(Plot.id == plot_id)
    )
    return res.scalars().first()


@router.patch("/{estate_id}", response_model=EstateResponse)
async def update_estate(
    estate_id: UUID,
    update: EstateUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(ESTATE_WRITE_PERM),
):
    estate = await _reload_estate(db, estate_id)
    if not estate:
        raise HTTPException(status_code=404, detail="Estate not found")

    for field, value in update.model_dump(exclude_unset=True).items():
        if field in ("total_land_size_sqm", "size_unit") and estate.plots:
            continue
        if field == "commission_tiers_json":
            value = normalize_commission_tiers(value) if value is not None else None
        setattr(estate, field, value)

    if estate.plots:
        estate.total_land_size_sqm = round(sum((p.size_sqm or 0.0) for p in estate.plots), 2)
        estate.size_unit = "SQM"

    await log_audit(db, current_user, "ESTATE_UPDATED", "estate", estate.id, {"name": estate.name})
    await db.commit()
    await plot_ws_manager.broadcast_plot_update(estate_id=str(estate_id), event="estate_svg_updated")
    db.expire_all()
    return _serialize_estate(await _reload_estate(db, estate_id))


_SVG_SHAPE_TAGS = {"path", "rect", "polygon", "circle", "ellipse"}
_SVG_IGNORED_GROUPS = {"layout", "layer_1", "layer1", "svg", "root", "map", "background", "bg"}
_SVG_SKIP_CONTAINERS = {"defs", "clippath", "mask", "pattern"}


def _format_group_name(gid: str) -> str:
    return re.sub(r"[-_]+", " ", gid).strip().title()


def _parse_optional_float(val: str | None) -> float | None:
    if not val:
        return None
    try:
        cleaned = re.sub(r"[^\d.]", "", str(val))
        return float(cleaned) if cleaned else None
    except ValueError:
        return None


def _parse_svg_plots(svg_text: str) -> list[dict]:
    """Extract plot shape elements (path, rect, polygon, circle, ellipse with id) and parent block/street from SVG."""
    try:
        root = ET.fromstring(svg_text.encode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid or unsafe SVG XML: {exc}")

    parsed: list[dict] = []
    seen_ids: set[str] = set()

    def walk(node: ET.Element, street_stack: list[str], skip: bool):
        tag = node.tag.split("}")[-1].lower()
        if tag in _SVG_SKIP_CONTAINERS or skip:
            return

        node_id = (node.attrib.get("id") or "").strip()
        next_stack = street_stack
        if tag == "g" and node_id and node_id.lower() not in _SVG_IGNORED_GROUPS:
            next_stack = [*street_stack, _format_group_name(node_id)]

        if tag in _SVG_SHAPE_TAGS and node_id and node_id not in seen_ids:
            seen_ids.add(node_id)
            street = (node.attrib.get("data-street") or "").strip() or (next_stack[-1] if next_stack else None)
            plot_num = (node.attrib.get("data-plot") or "").strip() or node_id
            parsed.append({
                "svg_id": node_id,
                "plot_number": plot_num,
                "street_name": street,
                "size_sqm": _parse_optional_float(node.attrib.get("data-size")),
                "rate_per_sqm": _parse_optional_float(node.attrib.get("data-rate")),
                "total_price": _parse_optional_float(node.attrib.get("data-price")),
            })

        for child in node:
            walk(child, next_stack, False)

    walk(root, [], False)
    return parsed


@router.post("/{estate_id}/svg/preview", dependencies=[Depends(limit_upload)])
async def preview_estate_svg(
    estate_id: UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(ESTATE_WRITE_PERM),
):
    """Inspect and sanitize an SVG master plan before uploading so the UI can warn before overwriting."""
    estate = await _reload_estate(db, estate_id)
    if not estate:
        raise HTTPException(status_code=404, detail="Estate not found")

    raw, _kind, _ext, _mime = await validate_upload(
        file, allowed_kinds=("svg",), max_bytes=MAX_SVG_BYTES, strip_exif=False
    )
    svg_text = minify_svg(raw.decode("utf-8", errors="ignore"))
    if "<svg" not in svg_text.lower():
        raise HTTPException(status_code=400, detail="Uploaded file must be a valid SVG")

    detected = _parse_svg_plots(svg_text)
    streets = sorted({p["street_name"] for p in detected if p.get("street_name")})

    plot_ids = [p.id for p in estate.plots]
    payments_count = 0
    if plot_ids:
        pay_res = await db.execute(select(Payment.id).where(Payment.plot_id.in_(plot_ids)))
        payments_count = len(pay_res.all())

    return {
        "estate_id": str(estate.id),
        "estate_name": estate.name,
        "detected_count": len(detected),
        "streets": streets,
        "sample_plots": detected[:8],
        "existing_plots_count": len(estate.plots),
        "existing_payments_count": payments_count,
        "requires_confirmation": len(estate.plots) > 0,
    }


@router.post("/{estate_id}/svg/digitize", dependencies=[Depends(limit_upload)])
async def digitize_estate_blueprint(
    estate_id: UUID,
    file: UploadFile = File(...),
    prefix: str = Form("Plot"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(ESTATE_WRITE_PERM),
):
    """Computer-vision (OpenCV) conversion of PNG/JPG survey layouts into sanitized interactive SVG plots."""
    estate = await _reload_estate(db, estate_id)
    if not estate:
        raise HTTPException(status_code=404, detail="Estate not found")

    raw, _kind, _ext, _mime = await validate_upload(
        file, allowed_kinds=("png", "jpeg", "webp"), max_bytes=MAX_IMAGE_BYTES, strip_exif=False
    )
    try:
        cv_result = digitize_raster_to_svg(raw, prefix=prefix)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

    clean_svg = minify_svg(cv_result["svg_text"])
    detected = _parse_svg_plots(clean_svg)
    streets = sorted({p["street_name"] for p in detected if p.get("street_name")})

    plot_ids = [p.id for p in estate.plots]
    payments_count = 0
    if plot_ids:
        pay_res = await db.execute(select(Payment.id).where(Payment.plot_id.in_(plot_ids)))
        payments_count = len(pay_res.all())

    return {
        "estate_id": str(estate.id),
        "estate_name": estate.name,
        "svg_text": clean_svg,
        "detected_count": len(detected),
        "streets": streets,
        "sample_plots": detected[:8],
        "existing_plots_count": len(estate.plots),
        "existing_payments_count": payments_count,
        "requires_confirmation": len(estate.plots) > 0,
    }


@router.post("/{estate_id}/svg", response_model=EstateResponse, dependencies=[Depends(limit_upload)])
async def upload_estate_svg(
    estate_id: UUID,
    file: UploadFile = File(...),
    confirm_overwrite: bool = Form(False),
    default_size_sqm: float = Form(500.0),
    default_rate_per_sqm: float = Form(15000.0),
    default_price: float = Form(0.0),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(ESTATE_WRITE_PERM),
):
    """Upload a sanitized SVG master plan for an estate; refuses destructive overwrite if payments exist."""
    if default_size_sqm <= 0 or default_rate_per_sqm < 0 or default_price < 0:
        raise HTTPException(status_code=400, detail="Default size and prices must be non-negative (size > 0).")

    estate = await _reload_estate(db, estate_id)
    if not estate:
        raise HTTPException(status_code=404, detail="Estate not found")

    raw, _kind, _ext, _mime = await validate_upload(
        file, allowed_kinds=("svg",), max_bytes=MAX_SVG_BYTES, strip_exif=False
    )
    svg_text = minify_svg(raw.decode("utf-8", errors="ignore"))
    if "<svg" not in svg_text.lower():
        raise HTTPException(status_code=400, detail="Uploaded file must be a valid SVG")

    detected = _parse_svg_plots(svg_text)
    existing_count = len(estate.plots)
    if existing_count > 0 and not confirm_overwrite:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Estate already has {existing_count} plot(s). Confirmation required to overwrite existing plots with {len(detected)} SVG plot(s).",
        )

    # Replace existing estate plots ONLY when no financial payment ledger rows depend on them
    if detected:
        plot_ids = [p.id for p in estate.plots]
        if plot_ids:
            pay_res = await db.execute(select(Payment.id).where(Payment.plot_id.in_(plot_ids)))
            pay_ids = [r[0] for r in pay_res.all()]
            if pay_ids:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Cannot overwrite estate plots that have existing payment or commission ledger records.",
                )
            await db.execute(delete(PlotInstallment).where(PlotInstallment.plot_id.in_(plot_ids)))
            await db.execute(sql_update(ServicePayment).where(ServicePayment.plot_id.in_(plot_ids)).values(plot_id=None))
            await db.execute(delete(Plot).where(Plot.estate_id == estate_id))
            await db.flush()

        for item in detected:
            size_sqm = item["size_sqm"] if item["size_sqm"] is not None else default_size_sqm
            rate = item["rate_per_sqm"] if item["rate_per_sqm"] is not None else default_rate_per_sqm
            price = (
                item["total_price"]
                if item["total_price"] is not None
                else (default_price if default_price > 0 else size_sqm * rate)
            )
            db.add(
                Plot(
                    estate_id=estate_id,
                    plot_number=item["plot_number"],
                    svg_id=item["svg_id"],
                    street_name=item["street_name"],
                    size_sqm=max(1.0, float(size_sqm)),
                    rate_per_sqm=max(0.0, float(rate)),
                    total_price=max(0.0, float(price)),
                    status=PlotStatus.AVAILABLE,
                )
            )

    estate.svg_master_plan = svg_text
    await db.flush()
    await _sync_estate_land_size(db, estate_id)
    safe_name = generate_server_filename(f"estate-{estate.id.hex[:8]}", ".svg")
    svg_bytes = svg_text.encode("utf-8")
    meta, drive_warning = try_upload_bytes_to_drive(
        svg_bytes,
        safe_name,
        "image/svg+xml",
        subfolder="estates",
    )
    if not meta:
        (UPLOAD_DIR / "estates" / safe_name).write_bytes(svg_bytes)

    await log_audit(
        db,
        current_user,
        "ESTATE_SVG_UPLOADED",
        "estate",
        estate.id,
        {
            "filename": file.filename,
            "plots_imported": len(detected),
            "overwritten_plots": existing_count,
            "drive_warning": drive_warning,
        },
    )
    await db.commit()
    await plot_ws_manager.broadcast_plot_update(estate_id=str(estate_id), event="estate_svg_updated")
    db.expire_all()
    return _serialize_estate(await _reload_estate(db, estate_id))


@router.post("/{estate_id}/image", response_model=EstateResponse, dependencies=[Depends(limit_upload)])
async def upload_estate_image(
    estate_id: UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(ESTATE_WRITE_PERM),
):
    """Upload a magic-byte validated estate showcase photo to Google Drive or local uploads."""
    estate = await _reload_estate(db, estate_id)
    if not estate:
        raise HTTPException(status_code=404, detail="Estate not found")

    raw, _kind, safe_ext, canonical_mime = await validate_upload(
        file, allowed_kinds=("png", "jpeg", "webp"), max_bytes=MAX_IMAGE_BYTES, strip_exif=True
    )
    filename = generate_server_filename("estate", safe_ext)
    meta, _ = try_upload_bytes_to_drive(
        raw,
        filename,
        canonical_mime,
        subfolder="estates",
    )
    if meta:
        estate.image_url = f"/api/v1/storage/drive/{meta['id']}"
    else:
        dest = UPLOAD_DIR / "estates" / filename
        dest.write_bytes(raw)
        estate.image_url = f"/uploads/estates/{filename}"

    await log_audit(db, current_user, "ESTATE_IMAGE_UPLOADED", "estate", estate.id, {"url": estate.image_url})
    await db.commit()
    await plot_ws_manager.broadcast_plot_update(estate_id=str(estate_id), event="estate_svg_updated")
    db.expire_all()
    return _serialize_estate(await _reload_estate(db, estate_id))


@router.delete("/{estate_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_estate(
    estate_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(ESTATE_WRITE_PERM),
):
    result = await db.execute(select(Estate).where(Estate.id == estate_id))
    estate = result.scalars().first()
    if not estate:
        raise HTTPException(status_code=404, detail="Estate not found")

    plot_ids = [r[0] for r in (await db.execute(select(Plot.id).where(Plot.estate_id == estate_id))).all()]
    if plot_ids:
        has_plot_payments = (await db.execute(select(Payment.id).where(Payment.plot_id.in_(plot_ids)).limit(1))).scalar()
        if has_plot_payments:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot delete estate because payments exist on its plots. Mark it Inactive instead.",
            )
    has_service_payments = (
        await db.execute(select(ServicePayment.id).where(ServicePayment.estate_id == estate_id).limit(1))
    ).scalar()
    if has_service_payments:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete estate because recorded service fee payments reference it. Mark it Inactive instead.",
        )

    await db.execute(sql_update(Client).where(Client.estate_id == estate_id).values(estate_id=None))
    await db.execute(sql_update(EventCampaign).where(EventCampaign.estate_id == estate_id).values(estate_id=None))
    await log_audit(db, current_user, "ESTATE_DELETED", "estate", estate.id, {"name": estate.name})
    await db.delete(estate)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Estate cannot be deleted because linked client or financial records still reference it.",
        ) from exc


# ─── Prototypes ───────────────────────────────────────────────────────────────

@router.get("/{estate_id}/prototypes", response_model=List[PrototypeResponse])
async def list_prototypes(
    estate_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(EstatePrototype).where(EstatePrototype.estate_id == estate_id).order_by(EstatePrototype.created_at.desc())
    )
    return result.scalars().all()


@router.post("/{estate_id}/prototypes", response_model=PrototypeResponse, status_code=status.HTTP_201_CREATED)
async def create_prototype(
    estate_id: UUID,
    proto: PrototypeCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(ESTATE_WRITE_PERM),
):
    res = await db.execute(select(Estate).where(Estate.id == estate_id))
    if not res.scalars().first():
        raise HTTPException(status_code=404, detail="Estate not found")

    new_proto = EstatePrototype(estate_id=estate_id, **proto.model_dump())
    db.add(new_proto)
    await db.flush()
    await log_audit(db, current_user, "PROTOTYPE_CREATED", "prototype", new_proto.id, {"name": new_proto.name, "estate_id": str(estate_id)})
    await db.commit()
    await db.refresh(new_proto)
    return new_proto


@router.patch("/{estate_id}/prototypes/{proto_id}", response_model=PrototypeResponse)
async def update_prototype(
    estate_id: UUID,
    proto_id: UUID,
    update: PrototypeUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(ESTATE_WRITE_PERM),
):
    res = await db.execute(
        select(EstatePrototype).where(EstatePrototype.id == proto_id, EstatePrototype.estate_id == estate_id)
    )
    proto = res.scalars().first()
    if not proto:
        raise HTTPException(status_code=404, detail="Prototype not found")

    for field, value in update.model_dump(exclude_unset=True).items():
        setattr(proto, field, value)

    await log_audit(
        db,
        current_user,
        "PROTOTYPE_UPDATED",
        "prototype",
        proto.id,
        {"name": proto.name, "estate_id": str(estate_id)},
    )
    await db.commit()
    await db.refresh(proto)
    return proto


@router.delete("/{estate_id}/prototypes/{proto_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_prototype(
    estate_id: UUID,
    proto_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(ESTATE_WRITE_PERM),
):
    res = await db.execute(
        select(EstatePrototype).where(EstatePrototype.id == proto_id, EstatePrototype.estate_id == estate_id)
    )
    proto = res.scalars().first()
    if not proto:
        raise HTTPException(status_code=404, detail="Prototype not found")

    await db.execute(sql_update(Plot).where(Plot.prototype_id == proto_id).values(prototype_id=None))
    await log_audit(
        db,
        current_user,
        "PROTOTYPE_DELETED",
        "prototype",
        proto.id,
        {"name": proto.name, "estate_id": str(estate_id)},
    )
    await db.delete(proto)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Prototype cannot be deleted because linked records reference it.",
        ) from exc


# ─── Plots ────────────────────────────────────────────────────────────────────

@router.get("/{estate_id}/plots", response_model=List[PlotResponse])
async def list_plots(
    estate_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Plot)
        .options(selectinload(Plot.client), selectinload(Plot.prototype))
        .where(Plot.estate_id == estate_id)
        .order_by(Plot.plot_number.asc())
    )
    return [_serialize_plot(p) for p in result.scalars().all()]


@router.post("/{estate_id}/plots", response_model=PlotResponse, status_code=status.HTTP_201_CREATED)
async def create_plot(
    estate_id: UUID,
    plot: PlotCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(ESTATE_WRITE_PERM),
):
    result = await db.execute(select(Estate).where(Estate.id == estate_id))
    if not result.scalars().first():
        raise HTTPException(status_code=404, detail="Estate not found")

    new_plot = Plot(**plot.model_dump(), estate_id=estate_id)
    if not new_plot.svg_id:
        new_plot.svg_id = new_plot.plot_number
    db.add(new_plot)
    await db.flush()
    await _sync_estate_land_size(db, estate_id)
    await log_audit(db, current_user, "PLOT_CREATED", "plot", new_plot.id, {"plot_number": new_plot.plot_number})
    await db.commit()
    await plot_ws_manager.broadcast_plot_update(estate_id=str(estate_id), plot_id=str(new_plot.id), status=new_plot.status.value)

    res = await db.execute(
        select(Plot).options(selectinload(Plot.client), selectinload(Plot.prototype)).where(Plot.id == new_plot.id)
    )
    return _serialize_plot(res.scalars().first())


@router.post("/{estate_id}/plots/bulk", response_model=List[PlotResponse], status_code=status.HTTP_201_CREATED)
async def bulk_create_plots(
    estate_id: UUID,
    bulk: BulkPlotsCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(ESTATE_WRITE_PERM),
):
    """Bulk-generate sequential plots for an estate."""
    result = await db.execute(select(Estate).where(Estate.id == estate_id))
    if not result.scalars().first():
        raise HTTPException(status_code=404, detail="Estate not found")

    if bulk.count < 1 or bulk.count > 200:
        raise HTTPException(status_code=400, detail="Count must be between 1 and 200")

    created_ids = []
    for i in range(bulk.start_number, bulk.start_number + bulk.count):
        num = f"{bulk.prefix}-{i:03d}"
        p = Plot(
            estate_id=estate_id,
            prototype_id=bulk.prototype_id,
            plot_number=num,
            street_name=bulk.street_name,
            svg_id=num,
            size_sqm=bulk.size_sqm,
            rate_per_sqm=bulk.rate_per_sqm,
            total_price=bulk.total_price,
            status=PlotStatus.AVAILABLE,
        )
        db.add(p)
        await db.flush()
        created_ids.append(p.id)

    await _sync_estate_land_size(db, estate_id)
    await log_audit(
        db,
        current_user,
        "PLOTS_BULK_CREATED",
        "estate",
        estate_id,
        {"prefix": bulk.prefix, "count": bulk.count},
    )
    await db.commit()
    await plot_ws_manager.broadcast_plot_update(estate_id=str(estate_id), event="plots_bulk_created")

    res = await db.execute(
        select(Plot)
        .options(selectinload(Plot.client), selectinload(Plot.prototype))
        .where(Plot.id.in_(created_ids))
        .order_by(Plot.plot_number.asc())
    )
    return [_serialize_plot(p) for p in res.scalars().all()]


@router.patch("/{estate_id}/plots/{plot_id}", response_model=PlotResponse)
async def update_plot(
    estate_id: UUID,
    plot_id: UUID,
    update: PlotUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(
        require_permission("can_manage_estates", "change_plot_price", "can_revoke_plot", "approve_payments", "admin_manager", "director")
    ),
):
    result = await db.execute(
        select(Plot)
        .options(selectinload(Plot.client), selectinload(Plot.prototype))
        .where(Plot.id == plot_id, Plot.estate_id == estate_id)
        .with_for_update()
    )
    plot = result.scalars().first()
    if not plot:
        raise HTTPException(status_code=404, detail="Plot not found")

    data = update.model_dump(exclude_unset=True)
    price_fields = {"rate_per_sqm", "total_price", "discount", "interest", "markup"}
    if any(k in data for k in price_fields) and not has_permission(current_user, *PRICE_WRITE_PERMS):
        raise HTTPException(status_code=403, detail="Insufficient permissions to modify plot prices, discounts, or interest.")

    if "status" in data and data["status"] is not None:
        try:
            new_status = PlotStatus(str(data["status"]).lower())
        except ValueError:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid status '{data['status']}'. Must be one of: available, reserved, pending, sold, revoked",
            )
        if new_status == PlotStatus.REVOKED and not has_permission(current_user, "can_revoke_plot", "admin_manager", "director"):
            raise HTTPException(status_code=403, detail="Permission 'can_revoke_plot' is required to revoke a plot.")
        data["status"] = new_status

    for field, value in data.items():
        setattr(plot, field, value)

    if plot.status in (PlotStatus.AVAILABLE, PlotStatus.REVOKED) and "client_id" not in data:
        plot.client_id = None

    await db.flush()
    await _sync_estate_land_size(db, estate_id)
    await log_audit(
        db,
        current_user,
        "PLOT_UPDATED",
        "plot",
        plot.id,
        {"plot_number": plot.plot_number, "fields": list(data.keys())},
    )
    await db.commit()
    await plot_ws_manager.broadcast_plot_update(estate_id=str(estate_id), plot_id=str(plot.id), status=plot.status.value)
    return _serialize_plot(await _reload_plot(db, plot_id))


@router.patch("/{estate_id}/plots/{plot_id}/status", response_model=PlotResponse)
async def update_plot_status(
    estate_id: UUID,
    plot_id: UUID,
    update: PlotStatusUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(
        require_permission("can_manage_estates", "can_revoke_plot", "approve_payments", "admin_manager", "director")
    ),
):
    result = await db.execute(
        select(Plot)
        .options(selectinload(Plot.client), selectinload(Plot.prototype))
        .where(Plot.id == plot_id, Plot.estate_id == estate_id)
        .with_for_update()
    )
    plot = result.scalars().first()
    if not plot:
        raise HTTPException(status_code=404, detail="Plot not found")

    old_status = plot.status.value
    try:
        new_status = PlotStatus(update.status.lower())
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status '{update.status}'. Must be one of: available, reserved, pending, sold, revoked",
        )
    if new_status == PlotStatus.REVOKED and not has_permission(current_user, "can_revoke_plot", "admin_manager", "director"):
        raise HTTPException(status_code=403, detail="Permission 'can_revoke_plot' is required to revoke a plot.")
    if update.client_id is not None and plot.client_id and plot.client_id != update.client_id and plot.status == PlotStatus.SOLD:
        raise HTTPException(status_code=409, detail="Plot is already sold to another client.")
    plot.status = new_status

    if update.client_id is not None:
        plot.client_id = update.client_id
    elif plot.status in (PlotStatus.AVAILABLE, PlotStatus.REVOKED):
        plot.client_id = None

    await log_audit(
        db,
        current_user,
        "PLOT_STATUS_CHANGED",
        "plot",
        plot.id,
        {"plot_number": plot.plot_number, "from": old_status, "to": plot.status.value},
    )
    await db.commit()
    await plot_ws_manager.broadcast_plot_update(estate_id=str(estate_id), plot_id=str(plot.id), status=plot.status.value)

    res = await db.execute(
        select(Plot).options(selectinload(Plot.client), selectinload(Plot.prototype)).where(Plot.id == plot_id)
    )
    return _serialize_plot(res.scalars().first())


@router.delete("/{estate_id}/plots/{plot_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_plot(
    estate_id: UUID,
    plot_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(ESTATE_WRITE_PERM),
):
    res = await db.execute(select(Plot).where(Plot.id == plot_id, Plot.estate_id == estate_id))
    plot = res.scalars().first()
    if not plot:
        raise HTTPException(status_code=404, detail="Plot not found")

    has_payments = (await db.execute(select(Payment.id).where(Payment.plot_id == plot_id).limit(1))).scalar()
    has_services = (
        await db.execute(select(ServicePayment.id).where(ServicePayment.plot_id == plot_id).limit(1))
    ).scalar()
    if has_payments or has_services:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete plot because payment or service fee records reference it.",
        )

    await log_audit(db, current_user, "PLOT_DELETED", "plot", plot.id, {"plot_number": plot.plot_number})
    await db.delete(plot)
    await db.flush()
    await _sync_estate_land_size(db, estate_id)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Plot cannot be deleted because linked records reference it.",
        ) from exc
