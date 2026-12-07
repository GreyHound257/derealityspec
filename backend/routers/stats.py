from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import func
from core.database import get_db
from core.security import get_current_user
from models.all import (
    Estate,
    Plot,
    Payment,
    AgentPay,
    PlotStatus,
    PaymentStatus,
    Client,
    User,
    OfficeExpense,
)

router = APIRouter()


@router.get("/")
async def get_dashboard_stats(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return real aggregated metrics across estates, plots, payments, debtors, and commissions."""
    estate_count = (await db.execute(select(func.count(Estate.id)))).scalar() or 0

    plot_counts = {}
    for s in PlotStatus:
        cnt = (await db.execute(select(func.count(Plot.id)).where(Plot.status == s))).scalar() or 0
        plot_counts[s.value] = cnt
    total_plots = sum(plot_counts.values())

    total_revenue = (
        await db.execute(select(func.sum(Payment.amount)).where(Payment.status == PaymentStatus.APPROVED))
    ).scalar() or 0

    pending_payments = (
        await db.execute(select(func.count(Payment.id)).where(Payment.status == PaymentStatus.PENDING))
    ).scalar() or 0

    unpaid_commissions = (
        await db.execute(select(func.sum(AgentPay.payout_amount)).where(AgentPay.status == "unpaid"))
    ).scalar() or 0

    total_expenses = (await db.execute(select(func.sum(OfficeExpense.amount)))).scalar() or 0
    client_count = (await db.execute(select(func.count(Client.id)))).scalar() or 0
    staff_count = (await db.execute(select(func.count(User.id)).where(User.is_active == True))).scalar() or 0

    # Calculate recoverables (balances on assigned plots)
    assigned_plots = (
        await db.execute(select(Plot).where(Plot.client_id.isnot(None), Plot.status != PlotStatus.REVOKED))
    ).scalars().all()
    recoverables = 0.0
    for p in assigned_plots:
        net = max(0.0, p.total_price - p.discount + p.interest + p.markup)
        paid = (
            await db.execute(
                select(func.sum(Payment.amount)).where(
                    Payment.plot_id == p.id, Payment.status == PaymentStatus.APPROVED
                )
            )
        ).scalar() or 0.0
        recoverables += max(0.0, net - float(paid))

    return {
        "estate_count": estate_count,
        "total_plots": total_plots,
        "plots_available": plot_counts.get("available", 0),
        "plots_reserved": plot_counts.get("reserved", 0),
        "plots_pending": plot_counts.get("pending", 0),
        "plots_sold": plot_counts.get("sold", 0),
        "plots_revoked": plot_counts.get("revoked", 0),
        "total_revenue_ngn": float(total_revenue),
        "recoverables_ngn": float(recoverables),
        "total_expenses_ngn": float(total_expenses),
        "pending_payments": pending_payments,
        "unpaid_commissions_ngn": float(unpaid_commissions),
        "client_count": client_count,
        "staff_count": staff_count,
    }
