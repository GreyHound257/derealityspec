from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from core.database import get_db
from core.security import get_current_user
from models.all import AuditLog, User
from schemas.audit import AuditLogResponse
from typing import List, Optional
from uuid import UUID

router = APIRouter()


@router.get("/", response_model=List[AuditLogResponse])
async def list_audit_logs(
    skip: int = 0,
    limit: int = 100,
    entity_type: Optional[str] = Query(None),
    actor_id: Optional[UUID] = Query(None),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List audit logs with pagination and optional filters."""
    query = select(AuditLog).order_by(AuditLog.created_at.desc()).offset(skip).limit(limit)

    if entity_type:
        query = query.where(AuditLog.entity_type == entity_type)
    if actor_id:
        query = query.where(AuditLog.actor_id == actor_id)

    result = await db.execute(query)
    return result.scalars().all()
