from pydantic import BaseModel, ConfigDict, EmailStr
from typing import Optional, Dict, List
from uuid import UUID
from datetime import datetime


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
    password: str
    referral_code: Optional[str] = None
    role_id: Optional[UUID] = None
    phone: Optional[str] = None
    department: Optional[str] = None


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
