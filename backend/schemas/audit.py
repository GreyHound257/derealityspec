from pydantic import BaseModel, ConfigDict
from typing import Optional, Any
from uuid import UUID
from datetime import datetime


class AuditLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    actor_id: Optional[UUID] = None
    actor_name: str
    action: str
    entity_type: str
    entity_id: Optional[str] = None
    details: Optional[Any] = None
    created_at: datetime
