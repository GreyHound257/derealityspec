import os
from datetime import date
from pathlib import Path
from typing import List
from uuid import UUID
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.audit import log_audit
from core.branding import get_brand_settings
from core.commissions import create_commissions_for_payment
from core.config import PRIVATE_UPLOAD_DIR, UPLOAD_DIR
from core.database import get_db
from core.gdrive import try_upload_bytes_to_drive
from core.rate_limit import limit_upload
from core.sanitize import sanitize_safe_url
from core.security import get_current_user, has_permission, require_permission
from core.uploads import MAX_IMAGE_BYTES, generate_server_filename, safe_resolve_under, validate_upload
from core.ws_hub import plot_ws_manager
from models.all import (
    AgentPay,
    Client,
    ClientStatus,
    OfficeExpense,
    Payment,
    PaymentStatus,
    Plot,
    PlotStatus,
    User,
)
from schemas.payments import (
    OfficeExpenseCreate,
    OfficeExpenseResponse,
    PaymentApprove,
    PaymentCreate,
    PaymentResponse,
)

router = APIRouter()

FINANCE_PERMS = ("approve_payments", "payment_authorization", "can_manage_payments", "accountant", "admin_manager", "director")


def _serialize_payment(p: Payment) -> PaymentResponse:
    return PaymentResponse(
        id=p.id,
        plot_id=p.plot_id,
        user_id=p.user_id,
        client_id=p.client_id,
        amount=p.amount,
        payment_method=p.payment_method,
        bank_description=p.bank_description,
        payment_date=p.payment_date,
        status=p.status,
        korapay_reference=p.korapay_reference,
        proof_of_receipt_url=p.proof_of_receipt_url,
        verified_by_admin_id=p.verified_by_admin_id,
        created_at=p.created_at,
        client_name=p.payment_client.full_name if p.payment_client else (p.user.full_name if p.user else None),
        plot_number=p.plot.plot_number if p.plot else None,
        estate_name=p.plot.estate.name if (p.plot and p.plot.estate) else None,
    )


@router.post("/upload-receipt", dependencies=[Depends(limit_upload)])
async def upload_receipt(file: UploadFile = File(...)):
    """Upload a proof-of-transfer receipt validated by magic bytes and stored outside public static directories."""
    clean_bytes, _kind, safe_ext, canonical_mime = await validate_upload(
        file,
        allowed_kinds=("png", "jpeg", "webp", "pdf"),
        max_bytes=MAX_IMAGE_BYTES,
        strip_exif=True,
    )
    filename = generate_server_filename("receipt", safe_ext)

    meta, drive_warning = try_upload_bytes_to_drive(
        clean_bytes,
        filename,
        canonical_mime,
        subfolder="receipts",
    )
    if meta:
        return {
            "storage": "google_drive",
            "file_id": meta["id"],
            "url": f"/api/v1/storage/drive/{meta['id']}",
            "web_view_link": meta.get("webViewLink"),
            "filename": meta["name"],
        }

    dest = PRIVATE_UPLOAD_DIR / "receipts" / filename
    dest.write_bytes(clean_bytes)
    return {
        "storage": "private_local",
        "url": f"/api/v1/payments/receipts/local/{filename}",
        "filename": filename,
        "warning": drive_warning,
    }


@router.get("/receipts/local/{filename}")
async def read_private_local_receipt(
    filename: str,
    current_user: User = Depends(require_permission(*FINANCE_PERMS, "can_manage_events")),
):
    """Serve locally stored payment/event receipts ONLY to authorized finance/events staff."""
    safe_private = safe_resolve_under(PRIVATE_UPLOAD_DIR / "receipts", filename)
    target: Path | None = safe_private if safe_private.exists() and safe_private.is_file() else None
    if target is None:
        safe_legacy = safe_resolve_under(UPLOAD_DIR / "receipts", filename)
        if safe_legacy.exists() and safe_legacy.is_file():
            target = safe_legacy
    if target is None:
        raise HTTPException(status_code=404, detail="Receipt file not found")

    ext = target.suffix.lower()
    mime_map = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".pdf": "application/pdf",
    }
    media_type = mime_map.get(ext, "application/octet-stream")
    return Response(
        content=target.read_bytes(),
        media_type=media_type,
        headers={
            "Content-Disposition": f'inline; filename="{target.name}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )


@router.get("/", response_model=List[PaymentResponse])
async def list_payments(
    skip: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = (
        select(Payment)
        .options(
            selectinload(Payment.payment_client),
            selectinload(Payment.user),
            selectinload(Payment.plot).selectinload(Plot.estate),
        )
        .order_by(Payment.created_at.desc())
    )
    if not has_permission(current_user, *FINANCE_PERMS):
        # Non-finance staff may only inspect payments they submitted or for clients they referred
        stmt = stmt.outerjoin(Client, Payment.client_id == Client.id).where(
            (Payment.user_id == current_user.id) | (Client.referred_by_id == current_user.id)
        )
    result = await db.execute(stmt.offset(skip).limit(limit))
    return [_serialize_payment(p) for p in result.scalars().all()]


@router.post("/", response_model=PaymentResponse, status_code=status.HTTP_201_CREATED)
async def create_payment(
    payment: PaymentCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(*FINANCE_PERMS, "record_payments", "marketer")),
):
    if not payment.client_id and not payment.user_id:
        raise HTTPException(status_code=400, detail="Either client_id or user_id must be provided")

    if payment.auto_approve and not has_permission(
        current_user, "approve_payments", "payment_authorization", "admin_manager", "director"
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only authorized finance approvers can record auto-approved payments.",
        )

    safe_receipt_url = None
    if payment.proof_of_receipt_url:
        safe_receipt_url = sanitize_safe_url(payment.proof_of_receipt_url, allow_relative=True)
        if not safe_receipt_url:
            raise HTTPException(status_code=400, detail="Invalid proof_of_receipt_url.")

    plot = None
    if payment.plot_id:
        plot_res = await db.execute(
            select(Plot)
            .options(selectinload(Plot.payments), selectinload(Plot.estate))
            .where(Plot.id == payment.plot_id)
            .with_for_update()
        )
        plot = plot_res.scalars().first()
        if not plot:
            raise HTTPException(status_code=404, detail="Plot not found")
        if payment.client_id and plot.client_id and plot.client_id != payment.client_id and plot.status != PlotStatus.AVAILABLE:
            raise HTTPException(status_code=409, detail="Plot is already allocated to another client.")

    initial_status = PaymentStatus.APPROVED if payment.auto_approve else PaymentStatus.PENDING
    new_payment = Payment(
        plot_id=payment.plot_id,
        client_id=payment.client_id,
        user_id=payment.user_id or current_user.id,
        amount=payment.amount,
        payment_method=payment.payment_method,
        bank_description=payment.bank_description,
        payment_date=payment.payment_date or date.today().isoformat(),
        proof_of_receipt_url=safe_receipt_url,
        status=initial_status,
        verified_by_admin_id=current_user.id if payment.auto_approve else None,
    )
    db.add(new_payment)
    await db.flush()

    if plot and payment.client_id:
        plot.client_id = payment.client_id

    if payment.auto_approve:
        if plot:
            net_price = max(0.0, plot.total_price - plot.discount + plot.interest + plot.markup)
            approved_sum = sum(x.amount for x in plot.payments if x.status == PaymentStatus.APPROVED)
            total_paid = (
                approved_sum
                if any(x.id == new_payment.id and x.status == PaymentStatus.APPROVED for x in plot.payments)
                else (approved_sum + payment.amount)
            )
            plot.status = PlotStatus.SOLD if total_paid >= net_price and net_price > 0 else PlotStatus.RESERVED

        if payment.client_id:
            c_res = await db.execute(select(Client).where(Client.id == payment.client_id).with_for_update())
            c = c_res.scalars().first()
            if c:
                c.status = ClientStatus.VERIFIED
                brand = await get_brand_settings(db)
                await create_commissions_for_payment(
                    db,
                    payment=new_payment,
                    client=c,
                    estate=plot.estate if plot else None,
                    brand_settings=brand,
                )
    else:
        if plot and plot.status == PlotStatus.AVAILABLE:
            plot.status = PlotStatus.PENDING

    await log_audit(
        db,
        current_user,
        "PAYMENT_RECORDED",
        "payment",
        new_payment.id,
        {"amount": payment.amount, "plot_number": plot.plot_number if plot else "Pending Allocation", "auto_approve": payment.auto_approve},
    )
    await db.commit()
    if plot:
        await plot_ws_manager.broadcast_plot_update(estate_id=str(plot.estate_id), plot_id=str(plot.id), status=plot.status.value)

    res = await db.execute(
        select(Payment)
        .options(
            selectinload(Payment.payment_client),
            selectinload(Payment.user),
            selectinload(Payment.plot).selectinload(Plot.estate),
        )
        .where(Payment.id == new_payment.id)
    )
    return _serialize_payment(res.scalars().first())


@router.patch("/{payment_id}/approve", response_model=PaymentResponse)
async def approve_payment(
    payment_id: UUID,
    approve: PaymentApprove,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission("approve_payments", "payment_authorization", "admin_manager", "director")),
):
    """Approve a payment atomically under row lock: updates plot status, verifies client, and logs unique agent commission."""
    result = await db.execute(
        select(Payment)
        .options(
            selectinload(Payment.payment_client),
            selectinload(Payment.user),
        )
        .where(Payment.id == payment_id)
        .with_for_update()
    )
    p = result.scalars().first()
    if not p:
        raise HTTPException(status_code=404, detail="Payment not found")
    if p.status == PaymentStatus.APPROVED:
        raise HTTPException(status_code=400, detail="Payment is already approved")

    plot = None
    if p.plot_id:
        plot = (
            await db.execute(
                select(Plot)
                .options(selectinload(Plot.payments), selectinload(Plot.estate))
                .where(Plot.id == p.plot_id)
                .with_for_update()
            )
        ).scalars().first()
        if plot and p.client_id and plot.client_id and plot.client_id != p.client_id and plot.status == PlotStatus.SOLD:
            raise HTTPException(status_code=409, detail="Target plot is already sold to another client.")

    # Never trust client-supplied verified_by_admin_id
    p.status = PaymentStatus.APPROVED
    p.verified_by_admin_id = current_user.id

    if plot:
        if p.client_id and not plot.client_id:
            plot.client_id = p.client_id
        net_price = max(0.0, plot.total_price - plot.discount + plot.interest + plot.markup)
        approved_sum = sum(x.amount for x in plot.payments if x.status == PaymentStatus.APPROVED)
        total_paid = approved_sum if any(x.id == p.id and x.status == PaymentStatus.APPROVED for x in plot.payments) else (approved_sum + p.amount)
        plot.status = PlotStatus.SOLD if total_paid >= net_price and net_price > 0 else PlotStatus.RESERVED

    if p.payment_client:
        p.payment_client.status = ClientStatus.VERIFIED
        brand = await get_brand_settings(db)
        await create_commissions_for_payment(
            db,
            payment=p,
            client=p.payment_client,
            estate=plot.estate if plot else None,
            brand_settings=brand,
            override_tier1_pct=approve.commission_percentage,
        )

    await log_audit(
        db,
        current_user,
        "PAYMENT_APPROVED",
        "payment",
        p.id,
        {
            "amount": p.amount,
            "plot_number": plot.plot_number if plot else None,
            "client_name": p.payment_client.full_name if p.payment_client else None,
        },
    )
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Duplicate commission or conflicting payment approval.") from exc
    if plot:
        await plot_ws_manager.broadcast_plot_update(estate_id=str(plot.estate_id), plot_id=str(plot.id), status=plot.status.value)

    res = await db.execute(
        select(Payment)
        .options(
            selectinload(Payment.payment_client),
            selectinload(Payment.user),
            selectinload(Payment.plot).selectinload(Plot.estate),
        )
        .where(Payment.id == payment_id)
    )
    return _serialize_payment(res.scalars().first())


@router.patch("/{payment_id}/reject", response_model=PaymentResponse)
async def reject_payment(
    payment_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission("approve_payments", "payment_authorization", "admin_manager", "director")),
):
    result = await db.execute(
        select(Payment)
        .options(selectinload(Payment.payment_client), selectinload(Payment.user))
        .where(Payment.id == payment_id)
        .with_for_update()
    )
    p = result.scalars().first()
    if not p:
        raise HTTPException(status_code=404, detail="Payment not found")

    p.status = PaymentStatus.REJECTED
    p.verified_by_admin_id = current_user.id

    if p.plot_id:
        plot = (
            await db.execute(
                select(Plot).options(selectinload(Plot.payments)).where(Plot.id == p.plot_id).with_for_update()
            )
        ).scalars().first()
        if plot and plot.status == PlotStatus.PENDING:
            other_active = any(
                x.id != p.id and x.status in (PaymentStatus.PENDING, PaymentStatus.APPROVED)
                for x in plot.payments
            )
            if not other_active:
                plot.status = PlotStatus.AVAILABLE
                plot.client_id = None

    await log_audit(db, current_user, "PAYMENT_REJECTED", "payment", p.id, {"amount": p.amount})
    await db.commit()
    if p.plot_id:
        await plot_ws_manager.broadcast_plot_update(plot_id=str(p.plot_id), status="rejected")
    res = await db.execute(
        select(Payment)
        .options(
            selectinload(Payment.payment_client),
            selectinload(Payment.user),
            selectinload(Payment.plot).selectinload(Plot.estate),
        )
        .where(Payment.id == payment_id)
    )
    return _serialize_payment(res.scalars().first())


@router.get("/expenses/list", response_model=List[OfficeExpenseResponse])
async def list_expenses(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission("can_manage_expenses", "approve_payments", "accountant", "admin_manager", "director")),
):
    res = await db.execute(
        select(OfficeExpense)
        .options(selectinload(OfficeExpense.given_to), selectinload(OfficeExpense.approved_by))
        .order_by(OfficeExpense.created_at.desc())
    )
    items = []
    for e in res.scalars().all():
        items.append(
            OfficeExpenseResponse(
                id=e.id,
                expense_type=e.expense_type,
                item=e.item,
                given_to_id=e.given_to_id,
                given_to_name=e.given_to.full_name if e.given_to else None,
                amount=e.amount,
                expense_date=e.expense_date,
                description=e.description,
                approved_by_id=e.approved_by_id,
                approved_by_name=e.approved_by.full_name if e.approved_by else None,
                created_at=e.created_at,
            )
        )
    return items


@router.post("/expenses", response_model=OfficeExpenseResponse, status_code=status.HTTP_201_CREATED)
async def create_expense(
    payload: OfficeExpenseCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission("can_manage_expenses", "approve_payments", "accountant", "admin_manager", "director")),
):
    exp = OfficeExpense(**payload.model_dump(), approved_by_id=current_user.id)
    db.add(exp)
    await db.flush()
    await log_audit(
        db,
        current_user,
        "OFFICE_EXPENSE_RECORDED",
        "expense",
        exp.id,
        {"item": exp.item, "amount": exp.amount, "type": exp.expense_type},
    )
    await db.commit()

    res = await db.execute(
        select(OfficeExpense)
        .options(selectinload(OfficeExpense.given_to), selectinload(OfficeExpense.approved_by))
        .where(OfficeExpense.id == exp.id)
    )
    e = res.scalars().first()
    return OfficeExpenseResponse(
        id=e.id,
        expense_type=e.expense_type,
        item=e.item,
        given_to_id=e.given_to_id,
        given_to_name=e.given_to.full_name if e.given_to else None,
        amount=e.amount,
        expense_date=e.expense_date,
        description=e.description,
        approved_by_id=e.approved_by_id,
        approved_by_name=e.approved_by.full_name if e.approved_by else None,
        created_at=e.created_at,
    )
