from pydantic import BaseModel, ConfigDict, EmailStr
from typing import Optional, List
from uuid import UUID
from datetime import datetime


class StaffCreate(BaseModel):
    full_name: str
    email: EmailStr
    password: str
    phone: Optional[str] = None
    address: Optional[str] = None
    department: Optional[str] = None
    role_id: Optional[UUID] = None
    referral_code: Optional[str] = None
    referred_by_id: Optional[UUID] = None
    identities: Optional[List[str]] = None
    dob: Optional[str] = None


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
