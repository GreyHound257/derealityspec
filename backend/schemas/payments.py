from pydantic import BaseModel, ConfigDict, Field
from typing import Optional
from uuid import UUID
from datetime import datetime
from models.all import PaymentStatus


class PaymentCreate(BaseModel):
    plot_id: Optional[UUID] = None
    client_id: Optional[UUID] = None
    user_id: Optional[UUID] = None
    amount: float = Field(gt=0, le=100_000_000_000)
    payment_method: str = Field(default="Bank Transfer", max_length=64)
    bank_description: Optional[str] = Field(default=None, max_length=500)
    payment_date: Optional[str] = Field(default=None, max_length=32)
    proof_of_receipt_url: Optional[str] = Field(default=None, max_length=1000)
    auto_approve: bool = False


class PaymentApprove(BaseModel):
    verified_by_admin_id: Optional[UUID] = None
    commission_percentage: float = Field(default=10.0, ge=0.0, le=100.0)


class PaymentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    plot_id: Optional[UUID] = None
    user_id: Optional[UUID] = None
    client_id: Optional[UUID] = None
    amount: float
    payment_method: str = "Bank Transfer"
    bank_description: Optional[str] = None
    payment_date: Optional[str] = None
    status: PaymentStatus
    korapay_reference: Optional[str] = None
    proof_of_receipt_url: Optional[str] = None
    verified_by_admin_id: Optional[UUID] = None
    created_at: datetime
    client_name: Optional[str] = None
    plot_number: Optional[str] = None
    estate_name: Optional[str] = None


class OfficeExpenseCreate(BaseModel):
    expense_type: str = Field(min_length=1, max_length=100)
    item: str = Field(min_length=1, max_length=200)
    given_to_id: Optional[UUID] = None
    amount: float = Field(gt=0, le=100_000_000_000)
    expense_date: str = Field(min_length=1, max_length=32)
    description: Optional[str] = Field(default=None, max_length=1000)


class OfficeExpenseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    expense_type: str
    item: str
    given_to_id: Optional[UUID] = None
    given_to_name: Optional[str] = None
    amount: float
    expense_date: str
    description: Optional[str] = None
    approved_by_id: Optional[UUID] = None
    approved_by_name: Optional[str] = None
    created_at: datetime
