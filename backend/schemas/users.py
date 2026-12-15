from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
import re
from typing import Optional, Dict, List
from uuid import UUID
from datetime import datetime


def validate_password_strength(v: str) -> str:
    if len(v) < 8 or len(v) > 128:
        raise ValueError("Password must be between 8 and 128 characters long.")
    if not re.search(r"[A-Za-z]", v) or not re.search(r"\d", v):
        raise ValueError("Password must contain at least one letter and one number.")
    return v


class RoleBase(BaseModel):
    name: str
    permissions: Dict[str, bool]


class RoleCreate(RoleBase):
    pass


class RoleUpdate(BaseModel):
    name: Optional[str] = None
    permissions: Optional[Dict[str, bool]] = None


class RoleResponse(RoleBase):
    model_config = ConfigDict(from_attributes=True)
    id: UUID


class UserBase(BaseModel):
    email: EmailStr
    full_name: str


class UserCreate(UserBase):
    password: str = Field(min_length=8, max_length=128)
    referral_code: Optional[str] = None
    role_id: Optional[UUID] = None
    phone: Optional[str] = None
    department: Optional[str] = None

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return validate_password_strength(v)


class UserResponse(UserBase):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    role_id: Optional[UUID] = None
    role_name: Optional[str] = None
    permissions: Dict[str, bool] = {}
    referral_code: Optional[str] = None
    referred_by_id: Optional[UUID] = None
    phone: Optional[str] = None
    department: Optional[str] = None
    identities: Optional[List[str]] = None
    is_active: bool = True
    created_at: datetime
    session_idle_minutes: Optional[int] = None
    session_expires_at: Optional[datetime] = None
