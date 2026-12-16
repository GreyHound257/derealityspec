import html
import secrets
from typing import Optional
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr
from sqlalchemy import func, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from core.audit import log_audit
from core.branding import get_brand_settings, wrap_branded_email_html
from core.database import get_db
from core.email_dispatch import dispatch_nodemailer
from core.rate_limit import limit_public_submission
from core.referrals import resolve_referral_code
from core.sanitize import sanitize_safe_url
from core.security import require_permission
from models.all import (
    Client,
    EmailLog,
    EventRegistration,
    ExternalReferrer,
    User,
)

router = APIRouter()

REFERRALS_PERM = require_permission(
    "can_manage_events", "can_manage_crm", "human_resources", "approve_payments", "admin_manager", "director"
)

CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


class ExternalReferrerCreate(BaseModel):
    full_name: str
    email: EmailStr
    phone: Optional[str] = None
    referral_code: Optional[str] = None
    code_prefix: Optional[str] = None
    notes: Optional[str] = None
    send_welcome_email: bool = True
    share_base_url: Optional[str] = None


class ExternalReferrerUpdate(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    referral_code: Optional[str] = None
    notes: Optional[str] = None
    is_active: Optional[bool] = None


class SendReferrerLinkRequest(BaseModel):
    share_base_url: Optional[str] = None
    target_path: str = "/register"


async def _generate_unique_code(db: AsyncSession, prefix: str = "DRS-REF") -> str:
    clean_prefix = "".join(ch for ch in (prefix or "DRS-REF").upper() if ch.isalnum() or ch == "-").strip("-")
    if not clean_prefix:
        clean_prefix = "DRS-REF"
    for _ in range(25):
        suffix = "".join(secrets.choice(CODE_ALPHABET) for _ in range(4))
        candidate = f"{clean_prefix}-{suffix}"
        u_hit = (await db.execute(select(User.id).where(func.upper(User.referral_code) == candidate))).scalar()
        e_hit = (
            await db.execute(select(ExternalReferrer.id).where(func.upper(ExternalReferrer.referral_code) == candidate))
        ).scalar()
        if not u_hit and not e_hit:
            return candidate
    raise HTTPException(status_code=500, detail="Could not generate unique referral code")


def _build_welcome_email_html(name: str, code: str, link: str, brand: dict) -> str:
    safe_name = html.escape(name or "")
    safe_code = html.escape(code or "")
    safe_link = html.escape(sanitize_safe_url(link, allow_relative=True) or "/")
    company = html.escape(brand.get("company_name") or "Referral Network")
    inner = (
        f"<h2>Welcome to the {company} Referral Network</h2>"
        f"<p>Hello <strong>{safe_name}</strong>,</p>"
        f"<p>Your personal referral profile is active. Share your code or referral link with prospective buyers and investors:</p>"
        f"<p><strong>Your Referral Code:</strong> <code>{safe_code}</code></p>"
        f"<p><strong>Your Shareable Link:</strong><br/><a href='{safe_link}'>{safe_link}</a></p>"
        f"<p>Anyone who registers through your link or enters your code will be attributed to you automatically.</p>"
    )
    return wrap_branded_email_html(brand, inner, badge_label="Referral Network")


@router.get("/lookup", dependencies=[Depends(limit_public_submission)])
async def lookup_referral(
    code: str = Query("", min_length=1),
    db: AsyncSession = Depends(get_db),
):
    """Public live lookup validating a staff or external referral code."""
    staff_user, ext_ref = await resolve_referral_code(db, code)
    if staff_user:
        return {
            "found": True,
            "kind": "staff",
            "name": staff_user.full_name,
            "code": staff_user.referral_code,
        }
    if ext_ref:
        return {
            "found": True,
            "kind": "external",
            "name": ext_ref.full_name,
            "code": ext_ref.referral_code,
        }
    return {"found": False}


@router.get("/external")
async def list_external_referrers(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(REFERRALS_PERM),
):
    """List external advocates/referrers with conversion counts and typed-referrer mentions."""
    refs = (await db.execute(select(ExternalReferrer).order_by(ExternalReferrer.created_at.desc()))).scalars().all()
    clients = (await db.execute(select(Client).order_by(Client.created_at.desc()))).scalars().all()
    regs = (await db.execute(select(EventRegistration).order_by(EventRegistration.created_at.desc()))).scalars().all()

    items = []
    for r in refs:
        c_count = sum(1 for c in clients if c.external_referrer_id == r.id)
        c_verified = sum(1 for c in clients if c.external_referrer_id == r.id and c.status.value == "verified")
        e_count = sum(1 for g in regs if g.external_referrer_id == r.id)
        e_verified = sum(1 for g in regs if g.external_referrer_id == r.id and g.payment_status == "verified")
        items.append(
            {
                "id": str(r.id),
                "full_name": r.full_name,
                "email": r.email,
                "phone": r.phone,
                "referral_code": r.referral_code,
                "notes": r.notes,
                "is_active": r.is_active,
                "created_at": r.created_at,
                "client_referrals": c_count,
                "verified_client_referrals": c_verified,
                "event_referrals": e_count,
                "verified_event_referrals": e_verified,
            }
        )

    typed_mentions = []
    for c in clients:
        if c.referred_by_text and not c.referred_by_id and not c.external_referrer_id:
            typed_mentions.append(
                {
                    "source": "client_register",
                    "lead_name": c.full_name,
                    "lead_email": c.email,
                    "referred_by_text": c.referred_by_text,
                    "created_at": c.created_at,
                }
            )
    for g in regs:
        if g.referred_by_text and not g.referrer_user_id and not g.external_referrer_id:
            typed_mentions.append(
                {
                    "source": "event_register",
                    "lead_name": g.full_name,
                    "lead_email": g.email,
                    "referred_by_text": g.referred_by_text,
                    "created_at": g.created_at,
                }
            )

    typed_mentions.sort(key=lambda x: str(x.get("created_at") or ""), reverse=True)
    return {"referrers": items, "typed_mentions": typed_mentions[:50]}


@router.post("/external", status_code=status.HTTP_201_CREATED)
async def create_external_referrer(
    payload: ExternalReferrerCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(REFERRALS_PERM),
):
    """Register an external referrer/advocate, issue a unique referral code, and optionally email their link."""
    norm_email = payload.email.strip().lower()
    dup_email = (
        await db.execute(select(ExternalReferrer).where(func.lower(ExternalReferrer.email) == norm_email))
    ).scalars().first()
    if dup_email:
        raise HTTPException(status_code=400, detail="An external referrer with this email already exists.")

    brand = await get_brand_settings(db)
    default_prefix = f"{brand.get('referral_prefix') or 'DRS'}-REF"
    if payload.referral_code and payload.referral_code.strip():
        code = payload.referral_code.strip().upper()
        u_hit = (await db.execute(select(User.id).where(func.upper(User.referral_code) == code))).scalar()
        e_hit = (
            await db.execute(select(ExternalReferrer.id).where(func.upper(ExternalReferrer.referral_code) == code))
        ).scalar()
        if u_hit or e_hit:
            raise HTTPException(status_code=400, detail=f"Referral code '{code}' is already in use.")
    else:
        code = await _generate_unique_code(db, payload.code_prefix or default_prefix)

    ext = ExternalReferrer(
        full_name=payload.full_name.strip(),
        email=norm_email,
        phone=(payload.phone or "").strip() or None,
        referral_code=code,
        notes=(payload.notes or "").strip() or None,
        created_by_id=current_user.id,
    )
    db.add(ext)
    await db.flush()

    email_status = None
    if payload.send_welcome_email:
        base = (payload.share_base_url or "").rstrip("/")
        link = f"{base}/register?ref={code}" if base else f"/register?ref={code}"
        company = brand.get("company_name") or "Referral Network"
        subject = f"Your {company} Referral Link & Code ({code})"
        html_body = _build_welcome_email_html(ext.full_name, code, link, brand)
        email_status, provider_resp = await dispatch_nodemailer(ext.email, subject, html_body)
        db.add(
            EmailLog(
                recipient_email=ext.email,
                recipient_name=ext.full_name,
                subject=subject,
                body_html=html_body,
                category="referral_onboarding",
                status=email_status,
                provider_response=provider_resp,
                sent_by_id=current_user.id,
            )
        )

    await log_audit(
        db,
        current_user,
        "EXTERNAL_REFERRER_CREATED",
        "external_referrer",
        ext.id,
        {"full_name": ext.full_name, "email": ext.email, "code": ext.referral_code},
    )
    await db.commit()
    await db.refresh(ext)
    return {
        "id": str(ext.id),
        "full_name": ext.full_name,
        "email": ext.email,
        "phone": ext.phone,
        "referral_code": ext.referral_code,
        "notes": ext.notes,
        "is_active": ext.is_active,
        "email_status": email_status,
    }


@router.patch("/external/{ref_id}")
async def update_external_referrer(
    ref_id: UUID,
    payload: ExternalReferrerUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(REFERRALS_PERM),
):
    ext = (await db.execute(select(ExternalReferrer).where(ExternalReferrer.id == ref_id))).scalars().first()
    if not ext:
        raise HTTPException(status_code=404, detail="External referrer not found")

    data = payload.model_dump(exclude_unset=True)
    if "referral_code" in data and data["referral_code"]:
        new_code = data["referral_code"].strip().upper()
        if new_code != ext.referral_code:
            u_hit = (await db.execute(select(User.id).where(func.upper(User.referral_code) == new_code))).scalar()
            e_hit = (
                await db.execute(
                    select(ExternalReferrer.id).where(
                        func.upper(ExternalReferrer.referral_code) == new_code,
                        ExternalReferrer.id != ref_id,
                    )
                )
            ).scalar()
            if u_hit or e_hit:
                raise HTTPException(status_code=400, detail=f"Referral code '{new_code}' is already in use.")
        data["referral_code"] = new_code

    for k, v in data.items():
        setattr(ext, k, v)

    await log_audit(db, current_user, "EXTERNAL_REFERRER_UPDATED", "external_referrer", ext.id, data)
    await db.commit()
    return {"message": "Updated", "referral_code": ext.referral_code, "is_active": ext.is_active}


@router.post("/external/{ref_id}/send-link")
async def send_referrer_link_email(
    ref_id: UUID,
    payload: SendReferrerLinkRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(REFERRALS_PERM),
):
    ext = (await db.execute(select(ExternalReferrer).where(ExternalReferrer.id == ref_id))).scalars().first()
    if not ext:
        raise HTTPException(status_code=404, detail="External referrer not found")

    brand = await get_brand_settings(db)
    base = (payload.share_base_url or "").rstrip("/")
    path = payload.target_path if payload.target_path.startswith("/") else f"/{payload.target_path}"
    sep = "&" if "?" in path else "?"
    link = f"{base}{path}{sep}ref={ext.referral_code}" if base else f"{path}{sep}ref={ext.referral_code}"
    company = brand.get("company_name") or "Referral Network"
    subject = f"Your {company} Referral Link & Code ({ext.referral_code})"
    html_body = _build_welcome_email_html(ext.full_name, ext.referral_code, link, brand)
    email_status, provider_resp = await dispatch_nodemailer(ext.email, subject, html_body)
    db.add(
        EmailLog(
            recipient_email=ext.email,
            recipient_name=ext.full_name,
            subject=subject,
            body_html=html_body,
            category="referral_onboarding",
            status=email_status,
            provider_response=provider_resp,
            sent_by_id=current_user.id,
        )
    )
    await db.commit()
    return {"status": email_status, "detail": provider_resp, "link": link}


@router.delete("/external/{ref_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_external_referrer(
    ref_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(REFERRALS_PERM),
):
    ext = (await db.execute(select(ExternalReferrer).where(ExternalReferrer.id == ref_id))).scalars().first()
    if not ext:
        raise HTTPException(status_code=404, detail="External referrer not found")

    await db.execute(
        update(Client).where(Client.external_referrer_id == ref_id).values(external_referrer_id=None)
    )
    await db.execute(
        update(EventRegistration)
        .where(EventRegistration.external_referrer_id == ref_id)
        .values(external_referrer_id=None)
    )
    await db.delete(ext)
    await log_audit(db, current_user, "EXTERNAL_REFERRER_DELETED", "external_referrer", ref_id, {"email": ext.email})
    await db.commit()
