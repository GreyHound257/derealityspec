from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import func
from core.database import get_db
from core.security import get_current_user, has_permission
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
    # Query 1: Fetch all independent scalar aggregates in a single DB round-trip
    agg_row = (
        await db.execute(
            select(
                select(func.count(Estate.id)).scalar_subquery().label("estate_count"),
                select(func.coalesce(func.sum(Payment.amount), 0.0))
                .where(Payment.status == PaymentStatus.APPROVED)
                .scalar_subquery()
                .label("total_revenue"),
                select(func.count(Payment.id))
                .where(Payment.status == PaymentStatus.PENDING)
                .scalar_subquery()
                .label("pending_payments"),
                select(func.coalesce(func.sum(AgentPay.payout_amount), 0.0))
                .where(AgentPay.status == "unpaid")
                .scalar_subquery()
                .label("unpaid_commissions"),
                select(func.coalesce(func.sum(OfficeExpense.amount), 0.0))
                .scalar_subquery()
                .label("total_expenses"),
                select(func.count(Client.id)).scalar_subquery().label("client_count"),
                select(func.count(User.id))
                .where(User.is_active == True)
                .scalar_subquery()
                .label("staff_count"),
            )
        )
    ).one()

    # Query 2: Grouped plot counts by status
    plot_status_rows = (
        await db.execute(select(Plot.status, func.count(Plot.id)).group_by(Plot.status))
    ).all()
    plot_counts = {
        (s.value if hasattr(s, "value") else str(s)): cnt for s, cnt in plot_status_rows
    }
    total_plots = sum(plot_counts.values())

    # Query 3: Single-query recoverables calculation (eliminates N+1 per-plot payment queries)
    approved_paid_subq = (
        select(
            Payment.plot_id.label("plot_id"),
            func.coalesce(func.sum(Payment.amount), 0.0).label("paid"),
        )
        .where(Payment.status == PaymentStatus.APPROVED, Payment.plot_id.isnot(None))
        .group_by(Payment.plot_id)
        .subquery()
    )
    net_expr = func.greatest(
        0.0,
        func.coalesce(Plot.total_price, 0.0)
        - func.coalesce(Plot.discount, 0.0)
        + func.coalesce(Plot.interest, 0.0)
        + func.coalesce(Plot.markup, 0.0),
    )
    paid_expr = func.coalesce(approved_paid_subq.c.paid, 0.0)
    recoverables = (
        await db.execute(
            select(func.coalesce(func.sum(func.greatest(0.0, net_expr - paid_expr)), 0.0))
            .select_from(Plot)
            .outerjoin(approved_paid_subq, Plot.id == approved_paid_subq.c.plot_id)
            .where(Plot.client_id.isnot(None), Plot.status != PlotStatus.REVOKED)
        )
    ).scalar() or 0.0

    can_view_finance = has_permission(
        current_user,
        "approve_payments",
        "payment_authorization",
        "can_manage_payments",
        "can_manage_expenses",
        "accountant",
        "admin_manager",
        "director",
    )
    return {
        "estate_count": int(agg_row.estate_count or 0),
        "total_plots": total_plots,
        "plots_available": plot_counts.get("available", 0),
        "plots_reserved": plot_counts.get("reserved", 0),
        "plots_pending": plot_counts.get("pending", 0),
        "plots_sold": plot_counts.get("sold", 0),
        "plots_revoked": plot_counts.get("revoked", 0),
        "total_revenue_ngn": float(agg_row.total_revenue or 0.0) if can_view_finance else 0.0,
        "recoverables_ngn": float(recoverables) if can_view_finance else 0.0,
        "total_expenses_ngn": float(agg_row.total_expenses or 0.0) if can_view_finance else 0.0,
        "pending_payments": int(agg_row.pending_payments or 0) if can_view_finance else 0,
        "unpaid_commissions_ngn": float(agg_row.unpaid_commissions or 0.0) if can_view_finance else 0.0,
        "client_count": int(agg_row.client_count or 0),
        "staff_count": int(agg_row.staff_count or 0),
    }
