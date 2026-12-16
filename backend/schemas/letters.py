from pydantic import BaseModel, ConfigDict
from typing import Optional, List
from uuid import UUID
from datetime import datetime
from models.all import LetterType


class LetterTemplateCreate(BaseModel):
    name: str
    letter_type: LetterType
    audience: str = "Clients"
    made_for: Optional[List[str]] = None
    body_html: str
    terms_html: Optional[str] = None


class LetterTemplateUpdate(BaseModel):
    name: Optional[str] = None
    letter_type: Optional[LetterType] = None
    audience: Optional[str] = None
    made_for: Optional[List[str]] = None
    body_html: Optional[str] = None
    terms_html: Optional[str] = None


class LetterTemplateResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    letter_type: LetterType
    audience: str = "Clients"
    made_for: Optional[List[str]] = None
    body_html: str
    terms_html: Optional[str] = None
    created_by_id: Optional[UUID] = None
    created_at: datetime
    updated_at: Optional[datetime] = None
    created_by_name: Optional[str] = None


class LetterGenerateRequest(BaseModel):
    client_name: str
    plot_number: str
    estate_name: str
    amount: Optional[float] = None
    date: Optional[str] = None
    reg_no: Optional[str] = None
