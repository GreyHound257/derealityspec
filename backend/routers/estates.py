from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.database import get_db
from core.security import get_current_user
from core.config import UPLOAD_DIR
from core.gdrive import try_upload_bytes_to_drive
from core.audit import log_audit
from models.all import Estate, EstatePrototype, Plot, PlotStatus, Payment, PaymentStatus, User
from schemas.estates import (
    EstateCreate,
    EstateUpdate,
    EstateResponse,
    PrototypeCreate,
    PrototypeUpdate,
    PrototypeResponse,
    PlotCreate,
    PlotUpdate,
    BulkPlotsCreate,
    PlotResponse,
    PlotStatusUpdate,
)
from typing import List
from uuid import UUID

router = APIRouter()


def _serialize_estate(estate: Estate) -> EstateResponse:
    plots = estate.plots or []
    return EstateResponse(
        id=estate.id,
        name=estate.name,
        total_land_size_sqm=estate.total_land_size_sqm,
        size_unit=estate.size_unit,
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
        min_price = min((p.total_price for p in plots), default=0)
        items.append({
            "id": str(e.id),
            "name": e.name,
            "location": e.location,
            "total_land_size_sqm": e.total_land_size_sqm,
            "size_unit": e.size_unit,
            "title_document": e.title_document,
            "description": e.description,
            "made_for": e.made_for or [],
            "features": e.features or [],
            "image_url": e.image_url or "/images/estate-showcase.jpg",
            "total_plots": len(plots),
            "available_plots": len(available),
            "starting_price": min_price,
            "available_plot_options": [
                {
                    "id": str(p.id),
                    "plot_number": p.plot_number,
                    "size_sqm": p.size_sqm,
                    "total_price": p.total_price,
                }
                for p in available[:30]
            ],
        })
    return items


# ─── Estates Sales Summary Sheet ──────────────────────────────────────────────

@router.get("/summary/sales")
async def estates_sales_summary(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Estate sales & receivables breakdown (matching the REMS sales summary table)."""
    result = await db.execute(
        select(Estate)
        .options(
            selectinload(Estate.plots).selectinload(Plot.client),
            selectinload(Estate.plots).selectinload(Plot.prototype),
            selectinload(Estate.plots).selectinload(Plot.payments),
        )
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
            "revenue_fully_paid": revenue_fully_paid,
            "payables_partly_paid": payables_partly_paid,
            "recoverables_debts": recoverables_debts,
            "rows": rows,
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
    current_user: User = Depends(get_current_user),
):
    new_estate = Estate(**estate.model_dump())
    db.add(new_estate)
    await db.flush()
    await log_audit(db, current_user, "ESTATE_CREATED", "estate", new_estate.id, {"name": new_estate.name})
    await db.commit()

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


async def _reload_estate(db: AsyncSession, estate_id: UUID) -> Estate:
    res = await db.execute(
        select(Estate).options(selectinload(Estate.plots)).where(Estate.id == estate_id)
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
    current_user: User = Depends(get_current_user),
):
    estate = await _reload_estate(db, estate_id)
    if not estate:
        raise HTTPException(status_code=404, detail="Estate not found")

    for field, value in update.model_dump(exclude_unset=True).items():
        setattr(estate, field, value)

    await log_audit(db, current_user, "ESTATE_UPDATED", "estate", estate.id, {"name": estate.name})
    await db.commit()
    return _serialize_estate(await _reload_estate(db, estate_id))


@router.post("/{estate_id}/svg", response_model=EstateResponse)
async def upload_estate_svg(
    estate_id: UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Upload an SVG master plan for an estate (stored in DB + best-effort archive in Drive/local)."""
    estate = await _reload_estate(db, estate_id)
    if not estate:
        raise HTTPException(status_code=404, detail="Estate not found")

    raw = await file.read()
    svg_text = raw.decode("utf-8", errors="ignore")
    if "<svg" not in svg_text.lower():
        raise HTTPException(status_code=400, detail="Uploaded file must be a valid SVG")

    estate.svg_master_plan = svg_text
    safe_name = f"{estate.name.replace(' ', '_')}-masterplan.svg"
    meta, drive_warning = try_upload_bytes_to_drive(
        raw,
        safe_name,
        "image/svg+xml",
        subfolder="estates",
    )
    if not meta:
        (UPLOAD_DIR / "estates" / safe_name).write_bytes(raw)

    await log_audit(
        db,
        current_user,
        "ESTATE_SVG_UPLOADED",
        "estate",
        estate.id,
        {"filename": file.filename, "drive_warning": drive_warning},
    )
    await db.commit()
    return _serialize_estate(await _reload_estate(db, estate_id))


@router.post("/{estate_id}/image", response_model=EstateResponse)
async def upload_estate_image(
    estate_id: UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Upload an estate showcase photo to Google Drive (if writable) or local uploads."""
    import uuid as _uuid

    estate = await _reload_estate(db, estate_id)
    if not estate:
        raise HTTPException(status_code=404, detail="Estate not found")

    ext = (file.filename or "estate.jpg").split(".")[-1].lower()
    if ext not in ("png", "jpg", "jpeg", "webp"):
        raise HTTPException(status_code=400, detail="Unsupported image format. Upload PNG, JPG, or WEBP.")

    raw = await file.read()
    filename = f"estate-{_uuid.uuid4().hex}.{ext}"
    meta, _ = try_upload_bytes_to_drive(
        raw,
        filename,
        file.content_type or f"image/{ext}",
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
    return _serialize_estate(await _reload_estate(db, estate_id))


@router.delete("/{estate_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_estate(
    estate_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Estate).where(Estate.id == estate_id))
    estate = result.scalars().first()
    if not estate:
        raise HTTPException(status_code=404, detail="Estate not found")
    await log_audit(db, current_user, "ESTATE_DELETED", "estate", estate.id, {"name": estate.name})
    await db.delete(estate)
    await db.commit()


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
    current_user: User = Depends(get_current_user),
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
    current_user: User = Depends(get_current_user),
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
    current_user: User = Depends(get_current_user),
):
    res = await db.execute(
        select(EstatePrototype).where(EstatePrototype.id == proto_id, EstatePrototype.estate_id == estate_id)
    )
    proto = res.scalars().first()
    if not proto:
        raise HTTPException(status_code=404, detail="Prototype not found")
    await db.delete(proto)
    await db.commit()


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
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Estate).where(Estate.id == estate_id))
    if not result.scalars().first():
        raise HTTPException(status_code=404, detail="Estate not found")

    new_plot = Plot(**plot.model_dump(), estate_id=estate_id)
    if not new_plot.svg_id:
        new_plot.svg_id = new_plot.plot_number
    db.add(new_plot)
    await db.flush()
    await log_audit(db, current_user, "PLOT_CREATED", "plot", new_plot.id, {"plot_number": new_plot.plot_number})
    await db.commit()

    res = await db.execute(
        select(Plot).options(selectinload(Plot.client), selectinload(Plot.prototype)).where(Plot.id == new_plot.id)
    )
    return _serialize_plot(res.scalars().first())


@router.post("/{estate_id}/plots/bulk", response_model=List[PlotResponse], status_code=status.HTTP_201_CREATED)
async def bulk_create_plots(
    estate_id: UUID,
    bulk: BulkPlotsCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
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

    await log_audit(
        db,
        current_user,
        "PLOTS_BULK_CREATED",
        "estate",
        estate_id,
        {"prefix": bulk.prefix, "count": bulk.count},
    )
    await db.commit()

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
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Plot)
        .options(selectinload(Plot.client), selectinload(Plot.prototype))
        .where(Plot.id == plot_id, Plot.estate_id == estate_id)
    )
    plot = result.scalars().first()
    if not plot:
        raise HTTPException(status_code=404, detail="Plot not found")

    data = update.model_dump(exclude_unset=True)
    if "status" in data and data["status"] is not None:
        try:
            data["status"] = PlotStatus(str(data["status"]).lower())
        except ValueError:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid status '{data['status']}'. Must be one of: available, reserved, pending, sold, revoked",
            )

    for field, value in data.items():
        setattr(plot, field, value)

    if plot.status in (PlotStatus.AVAILABLE, PlotStatus.REVOKED) and "client_id" not in data:
        plot.client_id = None

    await log_audit(
        db,
        current_user,
        "PLOT_UPDATED",
        "plot",
        plot.id,
        {"plot_number": plot.plot_number, "fields": list(data.keys())},
    )
    await db.commit()
    return _serialize_plot(await _reload_plot(db, plot_id))


@router.patch("/{estate_id}/plots/{plot_id}/status", response_model=PlotResponse)
async def update_plot_status(
    estate_id: UUID,
    plot_id: UUID,
    update: PlotStatusUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Plot)
        .options(selectinload(Plot.client), selectinload(Plot.prototype))
        .where(Plot.id == plot_id, Plot.estate_id == estate_id)
    )
    plot = result.scalars().first()
    if not plot:
        raise HTTPException(status_code=404, detail="Plot not found")

    old_status = plot.status.value
    try:
        plot.status = PlotStatus(update.status.lower())
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status '{update.status}'. Must be one of: available, reserved, pending, sold, revoked",
        )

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

    res = await db.execute(
        select(Plot).options(selectinload(Plot.client), selectinload(Plot.prototype)).where(Plot.id == plot_id)
    )
    return _serialize_plot(res.scalars().first())


@router.delete("/{estate_id}/plots/{plot_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_plot(
    estate_id: UUID,
    plot_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    res = await db.execute(select(Plot).where(Plot.id == plot_id, Plot.estate_id == estate_id))
    plot = res.scalars().first()
    if not plot:
        raise HTTPException(status_code=404, detail="Plot not found")
    await log_audit(db, current_user, "PLOT_DELETED", "plot", plot.id, {"plot_number": plot.plot_number})
    await db.delete(plot)
    await db.commit()
