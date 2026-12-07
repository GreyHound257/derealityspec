from pydantic import BaseModel, ConfigDict
from typing import Optional
from uuid import UUID
from datetime import datetime


class AgentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    full_name: str
    email: str
    referral_code: Optional[str] = None
    department: Optional[str] = None
    created_at: datetime
    commission_count: int = 0
    total_earned: float = 0.0


class CommissionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    agent_id: UUID
    payment_id: UUID
    commission_percentage: float
    payout_amount: float
    status: str
    created_at: datetime
    agent_name: Optional[str] = None
