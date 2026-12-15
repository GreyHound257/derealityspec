from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from typing import Optional, List
from uuid import UUID
from datetime import datetime
from schemas.users import validate_password_strength


class StaffCreate(BaseModel):
    full_name: str
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    phone: Optional[str] = None
    address: Optional[str] = None
    department: Optional[str] = None
    role_id: Optional[UUID] = None
    referral_code: Optional[str] = None
    referred_by_id: Optional[UUID] = None
    identities: Optional[List[str]] = None
    dob: Optional[str] = None
    salary_monthly: Optional[float] = Field(default=None, ge=0.0, le=100_000_000_000)
    employment_type: Optional[str] = "Full-Time"

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return validate_password_strength(v)


class StaffUpdate(BaseModel):
    full_name: Optional[str] = None
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    department: Optional[str] = None
    role_id: Optional[UUID] = None
    referral_code: Optional[str] = None
    identities: Optional[List[str]] = None
    dob: Optional[str] = None
    salary_monthly: Optional[float] = None
    employment_type: Optional[str] = None
    is_active: Optional[bool] = None


class StaffResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    full_name: str
    email: str
    phone: Optional[str] = None
    address: Optional[str] = None
    department: Optional[str] = None
    identities: Optional[List[str]] = None
    dob: Optional[str] = None
    salary_monthly: Optional[float] = None
    employment_type: Optional[str] = None
    is_active: bool
    role_id: Optional[UUID] = None
    referral_code: Optional[str] = None
    referred_by_id: Optional[UUID] = None
    created_at: datetime
    role_name: Optional[str] = None


class AttendanceCreate(BaseModel):
    user_id: UUID
    notes: Optional[str] = None


class AttendanceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    user_name: Optional[str] = None
    clock_in: datetime
    clock_out: Optional[datetime] = None
    date: str
    notes: Optional[str] = None


class MemoCreate(BaseModel):
    recipient_id: Optional[UUID] = None
    subject: str
    body: str


class MemoResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    sender_id: UUID
    sender_name: Optional[str] = None
    recipient_id: Optional[UUID] = None
    recipient_name: Optional[str] = None
    subject: str
    body: str
    is_read: bool
    created_at: datetime


class RoutineCreate(BaseModel):
    routine_date: str
    summary: str
    hours_worked: float = 8.0


class RoutineResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    user_name: Optional[str] = None
    routine_date: str
    summary: str
    hours_worked: float
    created_at: datetime


class LeaveCreate(BaseModel):
    leave_type: str = "Annual Leave"
    start_date: str
    end_date: str
    reason: str


class LeaveReview(BaseModel):
    status: str


class LeaveResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    user_name: Optional[str] = None
    leave_type: str
    start_date: str
    end_date: str
    reason: str
    status: str
    reviewed_by_name: Optional[str] = None
    created_at: datetime
