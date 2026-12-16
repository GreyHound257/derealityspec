from datetime import date, timedelta
from typing import List, Literal, Optional
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import update as sql_update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.audit import log_audit
from core.branding import get_brand_settings
from core.commissions import create_commissions_for_payment
from core.database import get_db
from core.payment_plans import generate_installment_schedule
from core.security import get_current_user, has_permission, require_permission
from core.ws_hub import plot_ws_manager
from models.all import (
    AgentPay,
    AuditLog,
    Client,
    ClientStatus,
    CrmSetting,
    Estate,
    Payment,
    PaymentStatus,
    Plot,
    PlotInstallment,
    PlotStatus,
    ServicePayment,
    User,
)
from schemas.clients import (
    ClientCreate,
    ClientPurchaseCreate,
    ClientResponse,
    ClientStatusUpdate,
    ClientUpdate,
    ServicePaymentCreate,
    ServicePaymentResponse,
)

router = APIRouter()

CLIENT_MANAGER_PERMS = (
    "can_manage_clients",
    "can_manage_crm",
    "approve_payments",
    "payment_authorization",
    "can_manage_payments",
    "can_manage_estates",
    "accountant",
    "human_resources",
    "admin_manager",
    "director",
)


def _serialize_client(c: Client) -> ClientResponse:
    return ClientResponse(
        id=c.id,
        full_name=c.full_name,
        email=c.email,
        phone=c.phone,
        address=c.address,
        permanent_address=c.permanent_address,
        office_address=c.office_address,
        marital_status=c.marital_status,
        occupation=c.occupation,
        next_of_kin_name=c.next_of_kin_name,
        next_of_kin_phone=c.next_of_kin_phone,
        next_of_kin_address=c.next_of_kin_address,
        dob=c.dob,
        referred_by_id=c.referred_by_id,
        referred_by_name=(
            c.referred_by.full_name
            if c.referred_by
            else (c.external_referrer.full_name if c.external_referrer else c.referred_by_text)
        ),
        external_referrer_id=c.external_referrer_id,
        referred_by_text=c.referred_by_text,
        estate_id=c.estate_id,
        estate_name=c.estate.name if c.estate else None,
        status=c.status,
        created_at=c.created_at,
    )


@router.get("/", response_model=List[ClientResponse])
async def list_clients(
    skip: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = (
        select(Client)
        .options(
            selectinload(Client.referred_by),
            selectinload(Client.external_referrer),
            selectinload(Client.estate),
        )
        .order_by(Client.created_at.desc())
    )
    if not has_permission(current_user, *CLIENT_MANAGER_PERMS):
        stmt = stmt.where(Client.referred_by_id == current_user.id)
    result = await db.execute(stmt.offset(skip).limit(limit))
    return [_serialize_client(c) for c in result.scalars().all()]


class ApplyPenaltyRequest(BaseModel):
    mode: Literal["percent", "fixed"]
    value: float = Field(gt=0, le=100_000_000_000)
    base: Literal["monthly", "balance", "total"] = "monthly"
    note: Optional[str] = Field(default=None, max_length=500)


@router.get("/debtors/list")
async def list_debtors(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(
        require_permission("approve_payments", "payment_authorization", "can_manage_crm", "accountant", "admin_manager", "director")
    ),
):
    """Categorize clients with unpaid balances and compute monthly installment due + warning window."""
    cfg_res = await db.execute(select(CrmSetting).where(CrmSetting.key == "debtors_automation"))
    cfg_row = cfg_res.scalars().first()
    cfg_val = (cfg_row.value if cfg_row and isinstance(cfg_row.value, dict) else {})
    days_before_due = int(cfg_val.get("days_before_due", 7) or 7)
    default_pct = float(cfg_val.get("default_interest_rate_pct", 5.0) or 5.0)

    result = await db.execute(
        select(Plot)
        .options(
            selectinload(Plot.client),
            selectinload(Plot.estate),
            selectinload(Plot.prototype),
            selectinload(Plot.payments),
            selectinload(Plot.installments),
        )
        .where(Plot.client_id.isnot(None), Plot.status != PlotStatus.REVOKED)
    )
    plots = result.scalars().all()
    today = date.today()
    today_str = today.isoformat()
    warn_cutoff_str = (today + timedelta(days=days_before_due)).isoformat()

    categorized = {"overdue": [], "due": [], "in_future": [], "no_due_date": []}
    due_soon_count = 0

    for p in plots:
        net_total = max(0.0, p.total_price - p.discount + p.interest + p.markup)
        paid = sum(pay.amount for pay in p.payments if pay.status == PaymentStatus.APPROVED)
        balance = max(0.0, net_total - paid)
        if balance <= 0:
            continue

        unpaid_insts = sorted([i for i in p.installments if not i.is_paid], key=lambda x: x.due_date)
        next_inst = unpaid_insts[0] if unpaid_insts else None
        next_due = next_inst.due_date if next_inst else None
        monthly_due = float(next_inst.amount_due) if next_inst else 0.0
        due_soon = bool(next_due and today_str <= next_due <= warn_cutoff_str)
        if due_soon:
            due_soon_count += 1

        item = {
            "plot_id": str(p.id),
            "client_id": str(p.client_id),
            "client_name": p.client.full_name if p.client else "Unknown",
            "client_email": p.client.email if p.client else "",
            "client_phone": p.client.phone if p.client else "",
            "estate_name": p.estate.name if p.estate else "",
            "plot_number": p.plot_number,
            "property": f"{p.estate.name if p.estate else ''} {p.prototype.name if p.prototype else ''} {p.plot_number}".strip(),
            "base_price": float(p.total_price),
            "interest": float(p.interest or 0.0),
            "total": net_total,
            "paid": paid,
            "balance": balance,
            "monthly_due": monthly_due,
            "due_date": next_due,
            "due_soon": due_soon,
        }

        if not next_due:
            categorized["no_due_date"].append(item)
        elif next_due < today_str:
            categorized["overdue"].append(item)
        elif next_due == today_str:
            categorized["due"].append(item)
        else:
            categorized["in_future"].append(item)

    return {
        **categorized,
        "warnings": {
            "overdue_count": len(categorized["overdue"]),
            "due_soon_count": due_soon_count,
            "days_before_due": days_before_due,
            "default_interest_rate_pct": default_pct,
        },
    }


@router.post("/debtors/{plot_id}/apply-penalty")
async def apply_debtor_penalty(
    plot_id: UUID,
    payload: ApplyPenaltyRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(
        require_permission(
            "approve_payments",
            "payment_authorization",
            "change_plot_price",
            "admin_manager",
            "director",
        )
    ),
):
    """Apply an explicit fixed (₦) or percentage penalty (on monthly due, remaining balance, or total price)."""
    if payload.value <= 0:
        raise HTTPException(status_code=400, detail="Penalty value must be greater than zero.")

    res = await db.execute(
        select(Plot)
        .options(
            selectinload(Plot.payments),
            selectinload(Plot.installments),
            selectinload(Plot.client),
            selectinload(Plot.estate),
        )
        .where(Plot.id == plot_id)
        .with_for_update()
    )
    plot = res.scalars().first()
    if not plot:
        raise HTTPException(status_code=404, detail="Plot not found.")

    net_total = max(0.0, plot.total_price - plot.discount + plot.interest + plot.markup)
    paid = sum(pay.amount for pay in plot.payments if pay.status == PaymentStatus.APPROVED)
    balance = max(0.0, net_total - paid)
    unpaid_insts = sorted([i for i in plot.installments if not i.is_paid], key=lambda x: x.due_date)
    monthly_due = float(unpaid_insts[0].amount_due) if unpaid_insts else 0.0

    if payload.mode == "fixed":
        base_amount = payload.value
        added_penalty = round(payload.value, 2)
    else:
        if payload.base == "monthly":
            if monthly_due <= 0:
                raise HTTPException(
                    status_code=400,
                    detail="This plot has no unpaid monthly installment amount. Choose Remaining Balance, Total Price, or Fixed Naira instead.",
                )
            base_amount = monthly_due
        elif payload.base == "balance":
            base_amount = balance
        else:
            base_amount = float(plot.total_price)
        added_penalty = round(base_amount * (payload.value / 100.0), 2)

    if added_penalty <= 0:
        raise HTTPException(status_code=400, detail="Computed penalty amount must be positive.")

    plot.interest = round((plot.interest or 0.0) + added_penalty, 2)
    await log_audit(
        db,
        current_user,
        "PLOT_PENALTY_APPLIED",
        "plot",
        plot.id,
        {
            "plot_number": plot.plot_number,
            "estate": plot.estate.name if plot.estate else None,
            "client": plot.client.full_name if plot.client else None,
            "mode": payload.mode,
            "value": payload.value,
            "base": payload.base if payload.mode == "percent" else "fixed",
            "base_amount": base_amount,
            "added_penalty": added_penalty,
            "new_interest": plot.interest,
            "note": payload.note,
        },
    )
    await db.commit()

    return {
        "plot_id": str(plot.id),
        "added_penalty": added_penalty,
        "new_interest": plot.interest,
        "new_total": max(0.0, plot.total_price - plot.discount + plot.interest + plot.markup),
    }


@router.post("/", response_model=ClientResponse, status_code=status.HTTP_201_CREATED)
async def create_client(
    client: ClientCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(*CLIENT_MANAGER_PERMS, "marketer")),
):
    email_norm = str(client.email).strip().lower()
    existing = await db.execute(select(Client).where(Client.email == email_norm))
    if existing.scalars().first():
        raise HTTPException(status_code=400, detail="Client with this email already exists")

    data = client.model_dump()
    data["email"] = email_norm
    if not has_permission(current_user, *CLIENT_MANAGER_PERMS):
        data["referred_by_id"] = current_user.id
    new_client = Client(**data)
    db.add(new_client)
    await db.flush()
    await log_audit(db, current_user, "CLIENT_CREATED", "client", new_client.id, {"email": new_client.email})
    await db.commit()

    res = await db.execute(
        select(Client)
        .options(
            selectinload(Client.referred_by),
            selectinload(Client.external_referrer),
            selectinload(Client.estate),
        )
        .where(Client.id == new_client.id)
    )
    return _serialize_client(res.scalars().first())


@router.get("/{client_id}", response_model=ClientResponse)
async def get_client(
    client_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Client)
        .options(
            selectinload(Client.referred_by),
            selectinload(Client.external_referrer),
            selectinload(Client.estate),
        )
        .where(Client.id == client_id)
    )
    client = result.scalars().first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")
    if client.referred_by_id != current_user.id and not has_permission(current_user, *CLIENT_MANAGER_PERMS):
        raise HTTPException(status_code=403, detail="Access denied for this client record.")
    return _serialize_client(client)


@router.patch("/{client_id}", response_model=ClientResponse)
async def update_client(
    client_id: UUID,
    update: ClientUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(*CLIENT_MANAGER_PERMS, "marketer")),
):
    result = await db.execute(select(Client).where(Client.id == client_id))
    client = result.scalars().first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")
    if client.referred_by_id != current_user.id and not has_permission(current_user, *CLIENT_MANAGER_PERMS):
        raise HTTPException(status_code=403, detail="Access denied for this client record.")

    updates = update.model_dump(exclude_unset=True)
    if "email" in updates and updates["email"] is not None:
        email_norm = str(updates["email"]).strip().lower()
        dup = (
            await db.execute(select(Client.id).where(Client.email == email_norm, Client.id != client_id))
        ).scalar()
        if dup:
            raise HTTPException(status_code=400, detail="Another client with this email already exists")
        updates["email"] = email_norm

    for field, value in updates.items():
        setattr(client, field, value)

    await log_audit(db, current_user, "CLIENT_UPDATED", "client", client.id, {"full_name": client.full_name})
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Client update conflicts with existing records.") from exc

    res = await db.execute(
        select(Client)
        .options(
            selectinload(Client.referred_by),
            selectinload(Client.external_referrer),
            selectinload(Client.estate),
        )
        .where(Client.id == client_id)
    )
    return _serialize_client(res.scalars().first())


@router.patch("/{client_id}/status", response_model=ClientResponse)
async def update_client_status(
    client_id: UUID,
    update: ClientStatusUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission("can_manage_clients", "approve_payments", "admin_manager", "director")),
):
    result = await db.execute(select(Client).where(Client.id == client_id))
    client = result.scalars().first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")

    client.status = update.status
    await log_audit(db, current_user, "CLIENT_STATUS_CHANGED", "client", client.id, {"status": update.status.value})
    await db.commit()

    res = await db.execute(
        select(Client)
        .options(
            selectinload(Client.referred_by),
            selectinload(Client.external_referrer),
            selectinload(Client.estate),
        )
        .where(Client.id == client_id)
    )
    return _serialize_client(res.scalars().first())


@router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_client(
    client_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission("can_manage_clients", "admin_manager", "director")),
):
    result = await db.execute(select(Client).where(Client.id == client_id))
    client = result.scalars().first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")

    has_payments = (
        await db.execute(select(Payment.id).where(Payment.client_id == client_id).limit(1))
    ).scalar()
    if has_payments:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete client because payment ledger records reference this profile.",
        )

    await db.execute(
        sql_update(Plot)
        .where(Plot.client_id == client_id)
        .values(client_id=None, status=PlotStatus.AVAILABLE)
    )
    await log_audit(db, current_user, "CLIENT_DELETED", "client", client.id, {"email": client.email})
    await db.delete(client)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Client cannot be deleted because linked property or ledger records reference it.",
        ) from exc


# ─── Client Properties & Sale Assignment ──────────────────────────────────────

@router.get("/{client_id}/properties")
async def get_client_properties(
    client_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get all plots assigned to a client with full payment & installment schedules."""
    client_chk = (await db.execute(select(Client).where(Client.id == client_id))).scalars().first()
    if not client_chk:
        raise HTTPException(status_code=404, detail="Client not found")
    if client_chk.referred_by_id != current_user.id and not has_permission(current_user, *CLIENT_MANAGER_PERMS):
        raise HTTPException(status_code=403, detail="Access denied for this client's properties.")
    res = await db.execute(
        select(Plot)
        .options(
            selectinload(Plot.estate),
            selectinload(Plot.prototype),
            selectinload(Plot.payments),
            selectinload(Plot.installments),
        )
        .where(Plot.client_id == client_id)
    )
    plots = res.scalars().all()
    items = []
    for p in plots:
        net_amount = max(0.0, p.total_price - p.discount + p.interest + p.markup)
        approved_paid = sum(pay.amount for pay in p.payments if pay.status == PaymentStatus.APPROVED)
        balance = max(0.0, net_amount - approved_paid)
        items.append({
            "plot_id": str(p.id),
            "estate_id": str(p.estate_id),
            "estate_name": p.estate.name if p.estate else "",
            "prototype_name": p.prototype.name if p.prototype else "",
            "prototype_nickname": p.prototype.nickname if p.prototype else "",
            "plot_number": p.plot_number,
            "allocation_ref": p.allocation_ref,
            "size_sqm": p.size_sqm,
            "amount": p.total_price,
            "discount": p.discount,
            "interest": p.interest,
            "markup": p.markup,
            "amount_purchased": net_amount,
            "amount_paid": approved_paid,
            "balance": balance,
            "status": p.status.value,
            "payments": [
                {
                    "id": str(pay.id),
                    "amount": pay.amount,
                    "payment_method": pay.payment_method,
                    "bank_description": pay.bank_description,
                    "payment_date": pay.payment_date or (pay.created_at.strftime("%Y-%m-%d") if pay.created_at else ""),
                    "status": pay.status.value,
                    "proof_of_receipt_url": pay.proof_of_receipt_url,
                }
                for pay in sorted(p.payments, key=lambda x: x.created_at, reverse=True)
            ],
            "installments": [
                {
                    "id": str(inst.id),
                    "due_date": inst.due_date,
                    "percentage": inst.percentage,
                    "amount_due": inst.amount_due,
                    "is_paid": inst.is_paid,
                }
                for inst in sorted(p.installments, key=lambda x: x.due_date)
            ],
        })
    return items


@router.post("/{client_id}/purchase")
async def assign_property_to_client(
    client_id: UUID,
    payload: ClientPurchaseCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(
        require_permission("can_manage_estates", "approve_payments", "payment_authorization", "admin_manager", "director")
    ),
):
    """Atomically assign an available plot to a client, enforce price/discount/approval RBAC, and record installments."""
    if (payload.discount > 0 or payload.markup > 0) and not has_permission(
        current_user, "change_plot_price", "approve_payments", "admin_manager", "director"
    ):
        raise HTTPException(status_code=403, detail="Insufficient permissions to apply price discounts or markups.")

    if payload.initial_payment > 0 and not has_permission(
        current_user, "approve_payments", "payment_authorization", "admin_manager", "director"
    ):
        raise HTTPException(
            status_code=403,
            detail="Only authorized finance approvers can record an immediate approved initial payment during allocation.",
        )

    client_res = await db.execute(select(Client).where(Client.id == client_id).with_for_update())
    client = client_res.scalars().first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")

    plot_res = await db.execute(
        select(Plot).options(selectinload(Plot.estate)).where(Plot.id == payload.plot_id).with_for_update()
    )
    plot = plot_res.scalars().first()
    if not plot:
        raise HTTPException(status_code=404, detail="Plot not found")
    if plot.client_id is not None and plot.client_id != client_id and plot.status != PlotStatus.AVAILABLE:
        raise HTTPException(status_code=409, detail="Plot is already allocated or reserved for another client.")
    if plot.status == PlotStatus.SOLD and plot.client_id != client_id:
        raise HTTPException(status_code=409, detail="Plot is already sold to another client")

    plot.client_id = client_id
    if payload.allocation_ref and payload.allocation_ref.strip():
        plot.allocation_ref = payload.allocation_ref.strip()
    plot.discount = payload.discount
    plot.interest = payload.interest
    plot.markup = payload.markup
    net_amount = max(0.0, plot.total_price - payload.discount + payload.interest + payload.markup)

    if payload.initial_payment >= net_amount and net_amount > 0:
        plot.status = PlotStatus.SOLD
        client.status = ClientStatus.VERIFIED
    else:
        plot.status = PlotStatus.RESERVED
        if payload.initial_payment > 0:
            client.status = ClientStatus.VERIFIED

    if payload.initial_payment > 0:
        payment = Payment(
            plot_id=plot.id,
            client_id=client_id,
            user_id=current_user.id,
            amount=payload.initial_payment,
            payment_method=payload.payment_method,
            bank_description=payload.bank_description,
            payment_date=payload.payment_date or date.today().isoformat(),
            status=PaymentStatus.APPROVED,
            verified_by_admin_id=current_user.id,
        )
        db.add(payment)
        await db.flush()

        brand = await get_brand_settings(db)
        await create_commissions_for_payment(
            db,
            payment=payment,
            client=client,
            estate=plot.estate,
            brand_settings=brand,
        )

    remaining_bal = max(0.0, net_amount - payload.initial_payment)
    if payload.installments:
        for inst in payload.installments:
            db.add(
                PlotInstallment(
                    plot_id=plot.id,
                    client_id=client_id,
                    due_date=inst.due_date,
                    percentage=inst.percentage,
                    amount_due=inst.amount_due,
                    is_paid=False,
                )
            )
    elif remaining_bal > 0 and (payload.plan_frequency or "custom").lower() not in {"custom", "outright"}:
        schedule = generate_installment_schedule(
            net_total=net_amount,
            remaining_balance=remaining_bal,
            frequency=payload.plan_frequency,
            start_date_str=payload.start_date or payload.payment_date,
            duration_months=payload.plan_duration_months,
            end_date_str=payload.end_date,
        )
        for item in schedule:
            db.add(
                PlotInstallment(
                    plot_id=plot.id,
                    client_id=client_id,
                    due_date=item["due_date"],
                    percentage=item["percentage"],
                    amount_due=item["amount_due"],
                    is_paid=False,
                )
            )

    await log_audit(
        db,
        current_user,
        "PROPERTY_SOLD",
        "plot",
        plot.id,
        {
            "plot_number": plot.plot_number,
            "client_name": client.full_name,
            "initial_payment": payload.initial_payment,
            "net_amount": net_amount,
            "plan_frequency": payload.plan_frequency,
        },
    )
    await db.commit()
    await plot_ws_manager.broadcast_plot_update(estate_id=str(plot.estate_id), plot_id=str(plot.id), status=plot.status.value)
    return {"message": "Property assigned successfully", "plot_id": str(plot.id)}


# ─── Client Services (Application Form, Legal Search, Dev Levy, etc.) ────────

@router.get("/{client_id}/services", response_model=List[ServicePaymentResponse])
async def list_client_services(
    client_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    client_chk = (await db.execute(select(Client).where(Client.id == client_id))).scalars().first()
    if not client_chk:
        raise HTTPException(status_code=404, detail="Client not found")
    if client_chk.referred_by_id != current_user.id and not has_permission(current_user, *CLIENT_MANAGER_PERMS):
        raise HTTPException(status_code=403, detail="Access denied.")
    res = await db.execute(
        select(ServicePayment)
        .where(ServicePayment.client_id == client_id)
        .order_by(ServicePayment.created_at.desc())
    )
    return res.scalars().all()


@router.post("/{client_id}/services", response_model=ServicePaymentResponse, status_code=status.HTTP_201_CREATED)
async def create_client_service(
    client_id: UUID,
    payload: ServicePaymentCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(
        require_permission("approve_payments", "payment_authorization", "can_manage_payments", "accountant", "admin_manager", "director")
    ),
):
    client_chk = (await db.execute(select(Client.id).where(Client.id == client_id))).scalar()
    if not client_chk:
        raise HTTPException(status_code=404, detail="Client not found")
    sp = ServicePayment(client_id=client_id, **payload.model_dump())
    db.add(sp)
    await db.flush()
    await log_audit(
        db,
        current_user,
        "SERVICE_PAYMENT_RECORDED",
        "client",
        client_id,
        {"service_type": payload.service_type, "amount": payload.amount},
    )
    await db.commit()
    await db.refresh(sp)
    return sp
