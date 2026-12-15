from pydantic import BaseModel, ConfigDict, EmailStr, Field
from typing import List, Literal, Optional
from uuid import UUID
from datetime import datetime


class HighlightItem(BaseModel):
    icon: str = "✨"
    title: str
    description: str = ""


class EventCampaignCreate(BaseModel):
    title: str
    slug: Optional[str] = None
    entry_type: Literal["event", "campaign"] = "event"
    layout_preset: Literal["webinar", "campaign"] = "webinar"
    theme_preset: Literal["drs_purple", "navy_cyan", "crimson_promo", "custom"] = "drs_purple"
    accent_color: str = "#6B21A8"
    surface_mode: Literal["light", "dark"] = "dark"
    badge_text: str = "EXCLUSIVE EVENT"
    event_date_label: Optional[str] = None
    countdown_at: Optional[datetime] = None
    show_countdown: bool = False
    headline: str
    subtitle: str = ""
    cover_image_url: Optional[str] = None
    highlights_json: List[HighlightItem] = []
    is_paid: bool = False
    ticket_price: float = Field(default=0.0, ge=0.0, le=100_000_000)
    max_slots: Optional[int] = Field(default=None, ge=1, le=1_000_000)
    whatsapp_group_url: Optional[str] = None
    meeting_url: Optional[str] = None
    brochure_url: Optional[str] = None
    auto_email_enabled: bool = True
    email_subject: Optional[str] = None
    email_body_html: Optional[str] = None
    require_occupation: bool = True
    require_heard_from: bool = True
    enable_referral_step: bool = True
    estate_id: Optional[UUID] = None
    show_on_website: bool = True
    is_published: bool = True


class EventCampaignUpdate(BaseModel):
    title: Optional[str] = None
    slug: Optional[str] = None
    entry_type: Optional[Literal["event", "campaign"]] = None
    layout_preset: Optional[Literal["webinar", "campaign"]] = None
    theme_preset: Optional[Literal["drs_purple", "navy_cyan", "crimson_promo", "custom"]] = None
    accent_color: Optional[str] = None
    surface_mode: Optional[Literal["light", "dark"]] = None
    badge_text: Optional[str] = None
    event_date_label: Optional[str] = None
    countdown_at: Optional[datetime] = None
    show_countdown: Optional[bool] = None
    headline: Optional[str] = None
    subtitle: Optional[str] = None
    cover_image_url: Optional[str] = None
    highlights_json: Optional[List[HighlightItem]] = None
    is_paid: Optional[bool] = None
    ticket_price: Optional[float] = None
    max_slots: Optional[int] = None
    whatsapp_group_url: Optional[str] = None
    meeting_url: Optional[str] = None
    brochure_url: Optional[str] = None
    auto_email_enabled: Optional[bool] = None
    email_subject: Optional[str] = None
    email_body_html: Optional[str] = None
    require_occupation: Optional[bool] = None
    require_heard_from: Optional[bool] = None
    enable_referral_step: Optional[bool] = None
    estate_id: Optional[UUID] = None
    show_on_website: Optional[bool] = None
    is_published: Optional[bool] = None


class ProofReceiptInput(BaseModel):
    url: str
    amount: Optional[float] = None
    reference: Optional[str] = None


class PublicEventRegistrationRequest(BaseModel):
    full_name: str
    email: EmailStr
    phone: Optional[str] = None
    occupation: Optional[str] = None
    heard_from: Optional[str] = None
    referral_code: Optional[str] = None
    referred_by_text: Optional[str] = None
    proof_receipts: List[ProofReceiptInput] = []
    notes: Optional[str] = None


class VerifyRegistrationRequest(BaseModel):
    status: Literal["verified", "rejected", "pending", "cancelled", "free"]
    send_email: bool = True
    notes: Optional[str] = None


class AdminEventRegistrationCreate(BaseModel):
    full_name: str
    email: EmailStr
    phone: Optional[str] = None
    occupation: Optional[str] = None
    heard_from: Optional[str] = None
    referral_code_used: Optional[str] = None
    referred_by_text: Optional[str] = None
    payment_status: Literal["free", "pending", "verified", "rejected", "cancelled"] = "free"
    amount_paid: float = 0.0
    notes: Optional[str] = None


class AdminEventRegistrationUpdate(BaseModel):
    full_name: Optional[str] = None
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    occupation: Optional[str] = None
    heard_from: Optional[str] = None
    referral_code_used: Optional[str] = None
    referred_by_text: Optional[str] = None
    payment_status: Optional[Literal["free", "pending", "verified", "rejected", "cancelled"]] = None
    amount_paid: Optional[float] = None
    notes: Optional[str] = None


class EventBlastRequest(BaseModel):
    subject: str
    body_html: str
    audience: Literal["all", "verified", "pending", "free"] = "all"
