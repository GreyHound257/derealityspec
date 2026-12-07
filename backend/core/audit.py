from sqlalchemy.ext.asyncio import AsyncSession
from models.all import AuditLog, User
from typing import Optional, Any


async def log_audit(
    db: AsyncSession,
    actor: Optional[User],
    action: str,
    entity_type: str,
    entity_id: Optional[Any] = None,
    details: Optional[dict] = None,
) -> AuditLog:
    """Create an immutable audit log entry inside the current transaction."""
    entry = AuditLog(
        actor_id=actor.id if actor else None,
        actor_name=actor.full_name if actor else "System",
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        details=details or {},
    )
    db.add(entry)
    return entry
