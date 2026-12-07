from pydantic import BaseModel, ConfigDict
from typing import Optional
from uuid import UUID
from datetime import datetime


class TaskCreate(BaseModel):
    title: str
    instructions: Optional[str] = None
    goals: Optional[str] = None
    assigned_to_id: Optional[UUID] = None
    assigned_by_id: Optional[UUID] = None
    priority: str = "normal"
    start_date: Optional[datetime] = None
    due_date: Optional[datetime] = None


class TaskUpdate(BaseModel):
    title: Optional[str] = None
    instructions: Optional[str] = None
    goals: Optional[str] = None
    assigned_to_id: Optional[UUID] = None
    assigned_by_id: Optional[UUID] = None
    priority: Optional[str] = None
    start_date: Optional[datetime] = None
    due_date: Optional[datetime] = None
    status: Optional[str] = None


class TaskResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    instructions: Optional[str] = None
    goals: Optional[str] = None
    assigned_to_id: Optional[UUID] = None
    assigned_by_id: Optional[UUID] = None
    priority: str
    start_date: Optional[datetime] = None
    due_date: Optional[datetime] = None
    status: str
    created_at: datetime
    assigned_to_name: Optional[str] = None
