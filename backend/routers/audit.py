from typing import List, Optional
from uuid import UUID
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from core.database import get_db
from core.security import require_permission
from models.all import AuditLog, User
from schemas.audit import AuditLogResponse

router = APIRouter()


@router.get("/", response_model=List[AuditLogResponse])
async def list_audit_logs(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    entity_type: Optional[str] = Query(None, max_length=64),
    actor_id: Optional[UUID] = Query(None),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission("can_view_audit", "admin_manager", "director")),
):
    """List audit logs with pagination and filters (restricted to authorized audit/admin roles)."""
    query = select(AuditLog).order_by(AuditLog.created_at.desc()).offset(skip).limit(limit)

    if entity_type:
        query = query.where(AuditLog.entity_type == entity_type)
    if actor_id:
        query = query.where(AuditLog.actor_id == actor_id)

    result = await db.execute(query)
    return result.scalars().all()
