from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.database import get_db
from core.security import get_current_user
from core.audit import log_audit
from models.all import (
    Client,
    ClientStatus,
    Plot,
    PlotStatus,
    PlotInstallment,
    Payment,
    PaymentStatus,
    ServicePayment,
    AgentPay,
    User,
)
from schemas.clients import (
    ClientCreate,
    ClientUpdate,
    ClientStatusUpdate,
    ClientResponse,
    ClientPurchaseCreate,
    ServicePaymentCreate,
    ServicePaymentResponse,
)
from typing import List
from uuid import UUID
from datetime import date

router = APIRouter()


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
        referred_by_name=c.referred_by.full_name if c.referred_by else None,
        estate_id=c.estate_id,
        estate_name=c.estate.name if c.estate else None,
        status=c.status,
        created_at=c.created_at,
    )


@router.get("/", response_model=List[ClientResponse])
async def list_clients(
    skip: int = 0,
    limit: int = 200,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Client)
        .options(selectinload(Client.referred_by), selectinload(Client.estate))
        .order_by(Client.created_at.desc())
        .offset(skip)
        .limit(limit)
    )
    return [_serialize_client(c) for c in result.scalars().all()]


@router.get("/debtors/list")
async def list_debtors(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Categorize clients with unpaid balances into overdue, due, in_future, no_due_date."""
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
    today_str = date.today().isoformat()

    categorized = {"overdue": [], "due": [], "in_future": [], "no_due_date": []}
    for p in plots:
        net_total = max(0.0, p.total_price - p.discount + p.interest + p.markup)
        paid = sum(pay.amount for pay in p.payments if pay.status == PaymentStatus.APPROVED)
        balance = max(0.0, net_total - paid)
        if balance <= 0:
            continue

        unpaid_insts = sorted([i for i in p.installments if not i.is_paid], key=lambda x: x.due_date)
        next_due = unpaid_insts[0].due_date if unpaid_insts else None

        item = {
            "plot_id": str(p.id),
            "client_id": str(p.client_id),
            "client_name": p.client.full_name if p.client else "Unknown",
            "client_email": p.client.email if p.client else "",
            "client_phone": p.client.phone if p.client else "",
            "property": f"{p.estate.name if p.estate else ''} {p.prototype.name if p.prototype else ''} {p.plot_number}".strip(),
            "total": net_total,
            "paid": paid,
            "balance": balance,
            "due_date": next_due,
        }

        if not next_due:
            categorized["no_due_date"].append(item)
        elif next_due < today_str:
            categorized["overdue"].append(item)
        elif next_due == today_str:
            categorized["due"].append(item)
        else:
            categorized["in_future"].append(item)

    return categorized


@router.post("/", response_model=ClientResponse, status_code=status.HTTP_201_CREATED)
async def create_client(
    client: ClientCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    existing = await db.execute(select(Client).where(Client.email == client.email))
    if existing.scalars().first():
        raise HTTPException(status_code=400, detail="Client with this email already exists")

    new_client = Client(**client.model_dump())
    db.add(new_client)
    await db.flush()
    await log_audit(db, current_user, "CLIENT_CREATED", "client", new_client.id, {"email": new_client.email})
    await db.commit()

    res = await db.execute(
        select(Client)
        .options(selectinload(Client.referred_by), selectinload(Client.estate))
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
        .options(selectinload(Client.referred_by), selectinload(Client.estate))
        .where(Client.id == client_id)
    )
    client = result.scalars().first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")
    return _serialize_client(client)


@router.patch("/{client_id}", response_model=ClientResponse)
async def update_client(
    client_id: UUID,
    update: ClientUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Client).where(Client.id == client_id))
    client = result.scalars().first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")

    for field, value in update.model_dump(exclude_unset=True).items():
        setattr(client, field, value)

    await log_audit(db, current_user, "CLIENT_UPDATED", "client", client.id, {"full_name": client.full_name})
    await db.commit()

    res = await db.execute(
        select(Client)
        .options(selectinload(Client.referred_by), selectinload(Client.estate))
        .where(Client.id == client_id)
    )
    return _serialize_client(res.scalars().first())


@router.patch("/{client_id}/status", response_model=ClientResponse)
async def update_client_status(
    client_id: UUID,
    update: ClientStatusUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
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
        .options(selectinload(Client.referred_by), selectinload(Client.estate))
        .where(Client.id == client_id)
    )
    return _serialize_client(res.scalars().first())


@router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_client(
    client_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Client).where(Client.id == client_id))
    client = result.scalars().first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")
    await log_audit(db, current_user, "CLIENT_DELETED", "client", client.id, {"email": client.email})
    await db.delete(client)
    await db.commit()


# ─── Client Properties & Sale Assignment ──────────────────────────────────────

@router.get("/{client_id}/properties")
async def get_client_properties(
    client_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get all plots assigned to a client with full payment & installment schedules."""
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
    current_user: User = Depends(get_current_user),
):
    """Assign an available plot to a client, record initial payment, and create due-date installments."""
    client_res = await db.execute(select(Client).where(Client.id == client_id))
    client = client_res.scalars().first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")

    plot_res = await db.execute(select(Plot).where(Plot.id == payload.plot_id))
    plot = plot_res.scalars().first()
    if not plot:
        raise HTTPException(status_code=404, detail="Plot not found")
    if plot.status == PlotStatus.SOLD and plot.client_id != client_id:
        raise HTTPException(status_code=400, detail="Plot is already sold to another client")

    plot.client_id = client_id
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

        # Log agent commission if client was referred
        if client.referred_by_id:
            db.add(
                AgentPay(
                    agent_id=client.referred_by_id,
                    payment_id=payment.id,
                    commission_percentage=10.0,
                    payout_amount=round(payload.initial_payment * 0.10, 2),
                    status="unpaid",
                )
            )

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
        },
    )
    await db.commit()
    return {"message": "Property assigned successfully", "plot_id": str(plot.id)}


# ─── Client Services (Application Form, Legal Search, Dev Levy, etc.) ────────

@router.get("/{client_id}/services", response_model=List[ServicePaymentResponse])
async def list_client_services(
    client_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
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
    current_user: User = Depends(get_current_user),
):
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
