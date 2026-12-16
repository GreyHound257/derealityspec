from pydantic import BaseModel, ConfigDict
from typing import Optional, List, Dict, Any
from uuid import UUID
from datetime import datetime


class EmailSendRequest(BaseModel):
    recipients: List[str]
    subject: str
    body_html: str
    category: str = "manual"
    nodemailer_url: Optional[str] = None


class EmailLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    recipient_email: str
    recipient_name: Optional[str] = None
    subject: str
    body_html: str
    category: str
    status: str
    provider_response: Optional[str] = None
    created_at: datetime


class CrmSettingUpdate(BaseModel):
    value: Dict[str, Any]


class CmsSettingsUpdate(BaseModel):
    company_name: Optional[str] = None
    tagline: Optional[str] = None
    contact_email: Optional[str] = None
    contact_phone: Optional[str] = None
    office_address: Optional[str] = None
    hero_title: Optional[str] = None
    hero_subtitle: Optional[str] = None
    about_html: Optional[str] = None
    services_json: Optional[List[Dict[str, Any]]] = None
    testimonials_json: Optional[List[Dict[str, Any]]] = None
    sliders_json: Optional[List[Dict[str, Any]]] = None
    slider_interval_seconds: Optional[int] = None
    management_json: Optional[List[Dict[str, Any]]] = None
    notification_prefs: Optional[Dict[str, Any]] = None
    logo_url: Optional[str] = None
    favicon_url: Optional[str] = None
    primary_color: Optional[str] = None
    accent_color: Optional[str] = None
    sidebar_color: Optional[str] = None
    referral_prefix: Optional[str] = None
    currency_symbol: Optional[str] = None
    currency_code: Optional[str] = None
    bank_name: Optional[str] = None
    bank_account_name: Optional[str] = None
    bank_account_number: Optional[str] = None
    secondary_bank_name: Optional[str] = None
    secondary_bank_account_name: Optional[str] = None
    secondary_bank_account_number: Optional[str] = None
    letterhead_url: Optional[str] = None
    letterhead_mode: Optional[str] = None
    letterhead_banner_align: Optional[str] = None
    letterhead_padding_top_mm: Optional[int] = None
    letterhead_padding_bottom_mm: Optional[int] = None
    letterhead_footer_text: Optional[str] = None
    email_banner_url: Optional[str] = None
    email_banner_mode: Optional[str] = None
    default_commission_tiers_json: Optional[List[Dict[str, Any]]] = None


class CmsPageCreate(BaseModel):
    title: str
    slug: str
    content_html: str = ""
    is_published: bool = True


class CmsPageUpdate(BaseModel):
    title: Optional[str] = None
    content_html: Optional[str] = None
    is_published: Optional[bool] = None


class CmsPageSubmission(BaseModel):
    name: str
    email: str
    phone: Optional[str] = None
    message: Optional[str] = None


class CmsPostCreate(BaseModel):
    title: str
    slug: str
    summary: str = ""
    content_html: str = ""
    cover_image_url: Optional[str] = None
    is_published: bool = True


class CmsPostUpdate(BaseModel):
    title: Optional[str] = None
    summary: Optional[str] = None
    content_html: Optional[str] = None
    cover_image_url: Optional[str] = None
    is_published: Optional[bool] = None
