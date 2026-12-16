from pydantic import BaseModel, ConfigDict, EmailStr, Field
from typing import Optional, List
from uuid import UUID
from datetime import datetime
from models.all import ClientStatus


class ClientCreate(BaseModel):
    full_name: str
    email: EmailStr
    phone: Optional[str] = None
    address: Optional[str] = None
    permanent_address: Optional[str] = None
    office_address: Optional[str] = None
    marital_status: Optional[str] = None
    occupation: Optional[str] = None
    next_of_kin_name: Optional[str] = None
    next_of_kin_phone: Optional[str] = None
    next_of_kin_address: Optional[str] = None
    dob: Optional[str] = None
    referred_by_id: Optional[UUID] = None
    external_referrer_id: Optional[UUID] = None
    referred_by_text: Optional[str] = None
    estate_id: Optional[UUID] = None


class ClientUpdate(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    permanent_address: Optional[str] = None
    office_address: Optional[str] = None
    marital_status: Optional[str] = None
    occupation: Optional[str] = None
    next_of_kin_name: Optional[str] = None
    next_of_kin_phone: Optional[str] = None
    next_of_kin_address: Optional[str] = None
    dob: Optional[str] = None
    estate_id: Optional[UUID] = None


class ClientStatusUpdate(BaseModel):
    status: ClientStatus


class ClientResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    full_name: str
    email: str
    phone: Optional[str] = None
    address: Optional[str] = None
    permanent_address: Optional[str] = None
    office_address: Optional[str] = None
    marital_status: Optional[str] = None
    occupation: Optional[str] = None
    next_of_kin_name: Optional[str] = None
    next_of_kin_phone: Optional[str] = None
    next_of_kin_address: Optional[str] = None
    dob: Optional[str] = None
    referred_by_id: Optional[UUID] = None
    referred_by_name: Optional[str] = None
    external_referrer_id: Optional[UUID] = None
    referred_by_text: Optional[str] = None
    estate_id: Optional[UUID] = None
    estate_name: Optional[str] = None
    status: ClientStatus
    created_at: datetime


class InstallmentInput(BaseModel):
    due_date: str = Field(min_length=1, max_length=32)
    percentage: float = Field(gt=0, le=100)
    amount_due: float = Field(gt=0, le=100_000_000_000)


class ClientPurchaseCreate(BaseModel):
    plot_id: UUID
    allocation_ref: Optional[str] = Field(default=None, max_length=100)
    discount: float = Field(default=0.0, ge=0.0, le=100_000_000_000)
    interest: float = Field(default=0.0, ge=0.0, le=100_000_000_000)
    markup: float = Field(default=0.0, ge=0.0, le=100_000_000_000)
    initial_payment: float = Field(default=0.0, ge=0.0, le=100_000_000_000)
    payment_method: str = Field(default="Bank Transfer", max_length=64)
    bank_description: Optional[str] = Field(default=None, max_length=500)
    payment_date: Optional[str] = Field(default=None, max_length=32)
    plan_frequency: str = Field(default="custom", max_length=32)
    plan_duration_months: Optional[int] = Field(default=None, ge=1, le=240)
    start_date: Optional[str] = Field(default=None, max_length=32)
    end_date: Optional[str] = Field(default=None, max_length=32)
    installments: List[InstallmentInput] = []


class ServicePaymentCreate(BaseModel):
    estate_id: Optional[UUID] = None
    plot_id: Optional[UUID] = None
    service_type: str = Field(min_length=1, max_length=100)
    amount: float = Field(gt=0, le=100_000_000_000)
    payment_method: str = Field(default="Bank Transfer", max_length=64)
    notes: Optional[str] = Field(default=None, max_length=1000)


class ServicePaymentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    client_id: UUID
    estate_id: Optional[UUID] = None
    plot_id: Optional[UUID] = None
    service_type: str
    amount: float
    payment_method: str
    notes: Optional[str] = None
    status: str
    created_at: datetime
