from typing import List
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from core.audit import log_audit
from core.database import get_db
from core.security import get_current_user, has_permission, require_permission
from core.ws_hub import plot_ws_manager
from models import Plot, PlotStatus, User
from schemas.plots import PlotResponse, PlotUpdateStatus

router = APIRouter()


@router.get("/", response_model=List[PlotResponse])
async def get_plots(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Fetch all plots. Must be authenticated."""
    result = await db.execute(select(Plot))
    return result.scalars().all()


@router.put("/{plot_id}/status", response_model=PlotResponse)
async def update_plot_status(
    plot_id: UUID,
    status_update: PlotUpdateStatus,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(
        require_permission("can_manage_estates", "can_revoke_plot", "approve_payments", "admin_manager", "director")
    ),
):
    """Update a plot's status under row lock and RBAC + audit logging."""
    if status_update.status == PlotStatus.REVOKED and not has_permission(
        current_user, "can_revoke_plot", "admin_manager", "director"
    ):
        raise HTTPException(status_code=403, detail="Permission 'can_revoke_plot' is required to revoke a plot.")

    result = await db.execute(select(Plot).where(Plot.id == plot_id).with_for_update())
    plot = result.scalars().first()
    if not plot:
        raise HTTPException(status_code=404, detail="Plot not found")

    old_status = plot.status.value if hasattr(plot.status, "value") else str(plot.status)
    plot.status = status_update.status
    await log_audit(
        db,
        current_user,
        "PLOT_STATUS_UPDATED",
        "plot",
        plot.id,
        {"plot_number": plot.plot_number, "from": old_status, "to": status_update.status.value},
    )
    await db.commit()
    await plot_ws_manager.broadcast_plot_update(estate_id=str(plot.estate_id), plot_id=str(plot.id), status=plot.status.value)
    await db.refresh(plot)
    return plot
