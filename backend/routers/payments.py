from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.database import get_db
from core.security import get_current_user, require_permission
from core.config import UPLOAD_DIR
from core.gdrive import try_upload_bytes_to_drive
from core.audit import log_audit
from models.all import (
    Payment,
    PaymentStatus,
    Plot,
    PlotStatus,
    Client,
    ClientStatus,
    AgentPay,
    OfficeExpense,
    User,
)
from schemas.payments import (
    PaymentCreate,
    PaymentApprove,
    PaymentResponse,
    OfficeExpenseCreate,
    OfficeExpenseResponse,
)
from typing import List
from uuid import UUID
from datetime import date
import uuid

router = APIRouter()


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


@router.post("/upload-receipt")
async def upload_receipt(file: UploadFile = File(...)):
    """Upload a proof-of-transfer receipt to Google Drive (if configured) or local uploads fallback."""
    ext = (file.filename or "receipt.png").split(".")[-1].lower()
    if ext not in ("png", "jpg", "jpeg", "webp", "pdf"):
        raise HTTPException(status_code=400, detail="Unsupported receipt format. Upload PNG, JPG, WEBP, or PDF.")
    filename = f"receipt-{uuid.uuid4().hex}.{ext}"
    content = await file.read()
    mime_map = {
        "png": "image/png",
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "webp": "image/webp",
        "pdf": "application/pdf",
    }

    meta, drive_warning = try_upload_bytes_to_drive(
        content,
        filename,
        mime_map.get(ext, "application/octet-stream"),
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

    dest = UPLOAD_DIR / "receipts" / filename
    dest.write_bytes(content)
    return {"storage": "local", "url": f"/uploads/receipts/{filename}", "filename": filename, "warning": drive_warning}


@router.get("/", response_model=List[PaymentResponse])
async def list_payments(
    skip: int = 0,
    limit: int = 200,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Payment)
        .options(
            selectinload(Payment.payment_client),
            selectinload(Payment.user),
            selectinload(Payment.plot).selectinload(Plot.estate),
        )
        .order_by(Payment.created_at.desc())
        .offset(skip)
        .limit(limit)
    )
    return [_serialize_payment(p) for p in result.scalars().all()]


@router.post("/", response_model=PaymentResponse, status_code=status.HTTP_201_CREATED)
async def create_payment(
    payment: PaymentCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not payment.client_id and not payment.user_id:
        raise HTTPException(status_code=400, detail="Either client_id or user_id must be provided")

    plot = None
    if payment.plot_id:
        plot_res = await db.execute(select(Plot).options(selectinload(Plot.payments)).where(Plot.id == payment.plot_id))
        plot = plot_res.scalars().first()
        if not plot:
            raise HTTPException(status_code=404, detail="Plot not found")

    initial_status = PaymentStatus.APPROVED if payment.auto_approve else PaymentStatus.PENDING
    new_payment = Payment(
        plot_id=payment.plot_id,
        client_id=payment.client_id,
        user_id=payment.user_id or current_user.id,
        amount=payment.amount,
        payment_method=payment.payment_method,
        bank_description=payment.bank_description,
        payment_date=payment.payment_date or date.today().isoformat(),
        proof_of_receipt_url=payment.proof_of_receipt_url,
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
            total_paid = sum(x.amount for x in plot.payments if x.status == PaymentStatus.APPROVED) + payment.amount
            plot.status = PlotStatus.SOLD if total_paid >= net_price and net_price > 0 else PlotStatus.RESERVED

        if payment.client_id:
            c_res = await db.execute(select(Client).where(Client.id == payment.client_id))
            c = c_res.scalars().first()
            if c:
                c.status = ClientStatus.VERIFIED
                if c.referred_by_id:
                    db.add(
                        AgentPay(
                            agent_id=c.referred_by_id,
                            payment_id=new_payment.id,
                            commission_percentage=10.0,
                            payout_amount=round(payment.amount * 0.10, 2),
                            status="unpaid",
                        )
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
    """Approve a payment: updates plot status, verifies client, and logs agent commission."""
    result = await db.execute(
        select(Payment)
        .options(
            selectinload(Payment.payment_client),
            selectinload(Payment.user),
            selectinload(Payment.plot).selectinload(Plot.payments),
            selectinload(Payment.plot).selectinload(Plot.estate),
        )
        .where(Payment.id == payment_id)
    )
    p = result.scalars().first()
    if not p:
        raise HTTPException(status_code=404, detail="Payment not found")
    if p.status == PaymentStatus.APPROVED:
        raise HTTPException(status_code=400, detail="Payment is already approved")

    p.status = PaymentStatus.APPROVED
    p.verified_by_admin_id = approve.verified_by_admin_id or current_user.id

    if p.plot:
        if p.client_id and not p.plot.client_id:
            p.plot.client_id = p.client_id
        net_price = max(0.0, p.plot.total_price - p.plot.discount + p.plot.interest + p.plot.markup)
        total_paid = sum(x.amount for x in p.plot.payments if x.status == PaymentStatus.APPROVED)
        p.plot.status = PlotStatus.SOLD if total_paid >= net_price and net_price > 0 else PlotStatus.RESERVED

    if p.payment_client:
        p.payment_client.status = ClientStatus.VERIFIED
        if p.payment_client.referred_by_id:
            pct = approve.commission_percentage or 10.0
            db.add(
                AgentPay(
                    agent_id=p.payment_client.referred_by_id,
                    payment_id=p.id,
                    commission_percentage=pct,
                    payout_amount=round(p.amount * (pct / 100.0), 2),
                    status="unpaid",
                )
            )

    await log_audit(
        db,
        current_user,
        "PAYMENT_APPROVED",
        "payment",
        p.id,
        {
            "amount": p.amount,
            "plot_number": p.plot.plot_number if p.plot else None,
            "client_name": p.payment_client.full_name if p.payment_client else None,
        },
    )
    await db.commit()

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
        .options(
            selectinload(Payment.payment_client),
            selectinload(Payment.user),
            selectinload(Payment.plot).selectinload(Plot.estate),
        )
        .where(Payment.id == payment_id)
    )
    p = result.scalars().first()
    if not p:
        raise HTTPException(status_code=404, detail="Payment not found")

    p.status = PaymentStatus.REJECTED
    p.verified_by_admin_id = current_user.id
    if p.plot and p.plot.status == PlotStatus.PENDING:
        p.plot.status = PlotStatus.AVAILABLE
        p.plot.client_id = None

    await log_audit(db, current_user, "PAYMENT_REJECTED", "payment", p.id, {"amount": p.amount})
    await db.commit()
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


# ─── Office Expenses ──────────────────────────────────────────────────────────

@router.get("/expenses/list", response_model=List[OfficeExpenseResponse])
async def list_expenses(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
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
    current_user: User = Depends(require_permission("can_manage_expenses", "approve_payments", "admin_manager", "director")),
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
