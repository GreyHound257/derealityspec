import html
import re
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.audit import log_audit
from core.database import get_db
from core.email_dispatch import dispatch_nodemailer
from core.rate_limit import limit_public_registration
from core.referrals import resolve_referral_code
from core.sanitize import sanitize_html, sanitize_safe_url
from core.security import require_permission
from models.all import EmailLog, EventCampaign, EventRegistration, User
from schemas.events import (
    AdminEventRegistrationCreate,
    AdminEventRegistrationUpdate,
    EventBlastRequest,
    EventCampaignCreate,
    EventCampaignUpdate,
    PublicEventRegistrationRequest,
    VerifyRegistrationRequest,
)

router = APIRouter()

EVENTS_PERM = require_permission(
    "can_manage_events", "can_manage_cms", "can_manage_crm", "approve_payments", "admin_manager", "director"
)
EVENTS_VERIFY_PERM = require_permission(
    "approve_payments", "payment_authorization", "can_manage_events", "admin_manager", "director"
)


def _slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")
    return s or "event"


def _norm_phone(phone: Optional[str]) -> str:
    digits = re.sub(r"\D+", "", phone or "")
    return digits[-10:] if len(digits) >= 7 else digits


def _serialize_event(ev: EventCampaign, regs: list[EventRegistration] | None = None, include_secret_links: bool = True) -> dict:
    reg_list = regs if regs is not None else []
    active_regs = [r for r in reg_list if r.payment_status not in ("rejected", "cancelled")]
    remaining = max(0, ev.max_slots - len(active_regs)) if ev.max_slots else None
    out = {
        "id": str(ev.id),
        "title": ev.title,
        "slug": ev.slug,
        "entry_type": ev.entry_type,
        "layout_preset": ev.layout_preset,
        "theme_preset": ev.theme_preset,
        "accent_color": ev.accent_color,
        "surface_mode": ev.surface_mode,
        "badge_text": ev.badge_text,
        "event_date_label": ev.event_date_label,
        "countdown_at": ev.countdown_at.isoformat() if ev.countdown_at else None,
        "show_countdown": ev.show_countdown,
        "headline": ev.headline,
        "subtitle": ev.subtitle,
        "cover_image_url": ev.cover_image_url,
        "highlights_json": ev.highlights_json or [],
        "is_paid": ev.is_paid,
        "ticket_price": float(ev.ticket_price or 0.0),
        "max_slots": ev.max_slots,
        "remaining_slots": remaining,
        "require_occupation": ev.require_occupation,
        "require_heard_from": ev.require_heard_from,
        "enable_referral_step": ev.enable_referral_step,
        "estate_id": str(ev.estate_id) if ev.estate_id else None,
        "show_on_website": ev.show_on_website,
        "is_published": ev.is_published,
        "created_at": ev.created_at.isoformat() if ev.created_at else None,
        "total_registrations": len(active_regs),
        "verified_count": sum(1 for r in reg_list if r.payment_status == "verified"),
        "pending_count": sum(1 for r in reg_list if r.payment_status == "pending"),
        "free_count": sum(1 for r in reg_list if r.payment_status == "free"),
        "total_collected": sum(float(r.amount_paid or 0.0) for r in reg_list if r.payment_status == "verified"),
    }
    if include_secret_links or not ev.is_paid:
        out["whatsapp_group_url"] = ev.whatsapp_group_url
        out["meeting_url"] = ev.meeting_url
        out["brochure_url"] = ev.brochure_url
    else:
        out["whatsapp_group_url"] = None
        out["meeting_url"] = None
        out["brochure_url"] = ev.brochure_url
    if include_secret_links:
        out["auto_email_enabled"] = ev.auto_email_enabled
        out["email_subject"] = ev.email_subject
        out["email_body_html"] = ev.email_body_html
    return out


def _serialize_registration(r: EventRegistration) -> dict:
    referrer_display = (
        r.referrer_user.full_name
        if r.referrer_user
        else (r.external_referrer.full_name if r.external_referrer else r.referred_by_text)
    )
    return {
        "id": str(r.id),
        "event_id": str(r.event_id),
        "full_name": r.full_name,
        "email": r.email,
        "phone": r.phone,
        "occupation": r.occupation,
        "heard_from": r.heard_from,
        "referral_code_used": r.referral_code_used,
        "referrer_display": referrer_display,
        "referred_by_text": r.referred_by_text,
        "payment_status": r.payment_status,
        "amount_paid": float(r.amount_paid or 0.0),
        "proof_receipts_json": r.proof_receipts_json or [],
        "verified_at": r.verified_at.isoformat() if r.verified_at else None,
        "notes": r.notes,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


def _build_event_email_html(ev: EventCampaign, attendee_name: str, pending_payment: bool = False) -> str:
    safe_title = html.escape(ev.title or "")
    safe_attendee = html.escape(attendee_name or "")
    links_html = ""
    if not pending_payment:
        parts = []
        if ev.whatsapp_group_url and (safe_wa := sanitize_safe_url(ev.whatsapp_group_url, allow_relative=False)):
            parts.append(f"<p><a href='{html.escape(safe_wa)}' style='color:#6b21a8;font-weight:bold;'>Join Event WhatsApp Group</a></p>")
        if ev.meeting_url and (safe_mt := sanitize_safe_url(ev.meeting_url, allow_relative=False)):
            parts.append(f"<p><a href='{html.escape(safe_mt)}' style='color:#6b21a8;font-weight:bold;'>Direct Access / Meeting Link</a></p>")
        if ev.brochure_url and (safe_br := sanitize_safe_url(ev.brochure_url, allow_relative=True)):
            parts.append(f"<p><a href='{html.escape(safe_br)}' style='color:#6b21a8;'>Download Brochure / Brief</a></p>")
        if parts:
            links_html = "<div style='padding:14px;background:#f5f3ff;border-radius:8px;margin:14px 0;'>" + "".join(parts) + "</div>"

    if pending_payment:
        return (
            f"<div style='font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1f2937;'>"
            f"<h2 style='color:#6b21a8;'>{safe_title} — Payment Proof Received</h2>"
            f"<p>Hello <strong>{safe_attendee}</strong>,</p>"
            f"<p>We have received your registration and transfer receipt for <strong>{safe_title}</strong>.</p>"
            f"<p>Our Accounts team is currently verifying your payment. Once confirmed, we will send your access link and seat confirmation immediately.</p>"
            f"<p style='font-size:12px;color:#6b7280;'>— De Reality Spec Ltd.</p>"
            f"</div>"
        )

    custom_body = sanitize_html((ev.email_body_html or "").strip())
    if custom_body:
        body_section = f"<div style='margin:12px 0;'>{custom_body}</div>"
    else:
        safe_date = html.escape(ev.event_date_label or "")
        body_section = (
            f"<p>Your seat/spot for <strong>{safe_title}</strong> is confirmed!</p>"
            + (f"<p><strong>Schedule / Offer Window:</strong> {safe_date}</p>" if safe_date else "")
        )

    return (
        f"<div style='font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1f2937;'>"
        f"<h2 style='color:#6b21a8;'>{safe_title}</h2>"
        f"<p>Hello <strong>{safe_attendee}</strong>,</p>"
        f"{body_section}"
        f"{links_html}"
        f"<p style='font-size:12px;color:#6b7280;'>— De Reality Spec Ltd.</p>"
        f"</div>"
    )


@router.get("/public")
async def list_public_events(db: AsyncSession = Depends(get_db)):
    """Public list of published events & campaigns marked show_on_website=True."""
    events = (
        await db.execute(
            select(EventCampaign)
            .where(EventCampaign.is_published.is_(True), EventCampaign.show_on_website.is_(True))
            .order_by(EventCampaign.created_at.desc())
        )
    ).scalars().all()
    all_regs = (await db.execute(select(EventRegistration))).scalars().all()
    regs_by_event: dict = {}
    for r in all_regs:
        regs_by_event.setdefault(r.event_id, []).append(r)
    return [_serialize_event(ev, regs_by_event.get(ev.id, []), include_secret_links=False) for ev in events]


@router.get("/public/{slug}")
async def get_public_event_by_slug(slug: str, db: AsyncSession = Depends(get_db)):
    """Fetch any published event/campaign by slug (including private funnel links)."""
    ev = (
        await db.execute(
            select(EventCampaign).where(EventCampaign.slug == slug, EventCampaign.is_published.is_(True))
        )
    ).scalars().first()
    if not ev:
        raise HTTPException(status_code=404, detail="Event or campaign not found")
    regs = (await db.execute(select(EventRegistration).where(EventRegistration.event_id == ev.id))).scalars().all()
    return _serialize_event(ev, regs, include_secret_links=False)


@router.post("/public/{slug}/register", status_code=status.HTTP_201_CREATED, dependencies=[Depends(limit_public_registration)])
async def register_for_public_event(
    slug: str,
    payload: PublicEventRegistrationRequest,
    db: AsyncSession = Depends(get_db),
):
    """Public registration for Free or Paid events/campaigns under row lock to prevent slot oversell."""
    ev = (
        await db.execute(
            select(EventCampaign).where(EventCampaign.slug == slug, EventCampaign.is_published.is_(True)).with_for_update()
        )
    ).scalars().first()
    if not ev:
        raise HTTPException(status_code=404, detail="Event or campaign not found")

    norm_email = payload.email.strip().lower()
    norm_ph = _norm_phone(payload.phone)
    existing_regs = (
        await db.execute(
            select(EventRegistration).where(
                EventRegistration.event_id == ev.id,
                EventRegistration.payment_status.notin_(["rejected", "cancelled"]),
            )
        )
    ).scalars().all()
    if any((r.email or "").strip().lower() == norm_email for r in existing_regs):
        raise HTTPException(status_code=400, detail="This email address is already registered for this event.")
    if norm_ph and len(norm_ph) >= 7 and any(_norm_phone(r.phone) == norm_ph for r in existing_regs):
        raise HTTPException(status_code=400, detail="This phone number is already registered for this event.")

    if ev.max_slots and len(existing_regs) >= ev.max_slots:
        raise HTTPException(status_code=400, detail="All available slots for this event are filled.")

    receipts = []
    for r in (payload.proof_receipts or []):
        item = r.model_dump()
        safe_u = sanitize_safe_url(item.get("url"), allow_relative=True)
        if not safe_u:
            raise HTTPException(status_code=400, detail="Invalid proof receipt URL.")
        item["url"] = safe_u
        receipts.append(item)
    if ev.is_paid:
        if not receipts:
            raise HTTPException(
                status_code=400,
                detail="Proof of Transfer receipt is required for paid events.",
            )
        if any(not r.get("amount") or float(r.get("amount") or 0) <= 0 for r in receipts):
            raise HTTPException(
                status_code=400,
                detail="Please enter a valid payment amount for every uploaded receipt.",
            )
        amount_paid = sum(float(r.get("amount") or 0.0) for r in receipts)
        payment_status = "pending"
    else:
        amount_paid = 0.0
        payment_status = "free"

    staff_ref, ext_ref = await resolve_referral_code(db, payload.referral_code)
    typed_referrer = (payload.referred_by_text or "").strip() or None

    reg = EventRegistration(
        event_id=ev.id,
        full_name=payload.full_name.strip(),
        email=norm_email,
        phone=(payload.phone or "").strip() or None,
        occupation=(payload.occupation or "").strip() or None,
        heard_from=(payload.heard_from or "").strip() or None,
        referral_code_used=(
            staff_ref.referral_code
            if staff_ref
            else (ext_ref.referral_code if ext_ref else ((payload.referral_code or "").strip().upper() or None))
        ),
        referrer_user_id=staff_ref.id if staff_ref else None,
        external_referrer_id=ext_ref.id if ext_ref else None,
        referred_by_text=typed_referrer,
        payment_status=payment_status,
        amount_paid=amount_paid,
        proof_receipts_json=receipts,
        notes=(payload.notes or "").strip() or None,
    )
    db.add(reg)
    await db.flush()

    if ev.auto_email_enabled:
        pending_flag = ev.is_paid
        subject = (
            f"{ev.title} — Receipt Received (Pending Verification)"
            if pending_flag
            else (ev.email_subject or f"You're Confirmed: {ev.title}")
        )
        html = _build_event_email_html(ev, reg.full_name, pending_payment=pending_flag)
        email_status, provider_resp = await dispatch_nodemailer(reg.email, subject, html)
        db.add(
            EmailLog(
                recipient_email=reg.email,
                recipient_name=reg.full_name,
                subject=subject,
                body_html=html,
                category="event_registration",
                status=email_status,
                provider_response=provider_resp,
            )
        )

    await db.commit()
    return {
        "message": (
            "Registration & receipt submitted for verification."
            if ev.is_paid
            else "Registration confirmed!"
        ),
        "registration_id": str(reg.id),
        "payment_status": reg.payment_status,
        "whatsapp_group_url": None if ev.is_paid else ev.whatsapp_group_url,
        "meeting_url": None if ev.is_paid else ev.meeting_url,
        "brochure_url": ev.brochure_url,
    }


@router.get("/")
async def list_all_events(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(EVENTS_PERM),
):
    events = (await db.execute(select(EventCampaign).order_by(EventCampaign.created_at.desc()))).scalars().all()
    all_regs = (await db.execute(select(EventRegistration))).scalars().all()
    regs_by_event: dict = {}
    for r in all_regs:
        regs_by_event.setdefault(r.event_id, []).append(r)
    return [_serialize_event(ev, regs_by_event.get(ev.id, []), include_secret_links=True) for ev in events]


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_event(
    payload: EventCampaignCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(EVENTS_PERM),
):
    slug = _slugify(payload.slug or payload.title)
    dup = (await db.execute(select(EventCampaign.id).where(EventCampaign.slug == slug))).scalar()
    if dup:
        raise HTTPException(status_code=400, detail=f"An event/campaign with slug '/events/{slug}' already exists.")

    data = payload.model_dump()
    data["slug"] = slug
    data["highlights_json"] = [h.model_dump() for h in payload.highlights_json]
    data["email_body_html"] = sanitize_html(data.get("email_body_html")) if data.get("email_body_html") else None
    data["created_by_id"] = current_user.id

    ev = EventCampaign(**data)
    db.add(ev)
    await db.flush()
    await log_audit(db, current_user, "EVENT_CREATED", "event", ev.id, {"title": ev.title, "slug": ev.slug})
    await db.commit()
    await db.refresh(ev)
    return _serialize_event(ev, [], include_secret_links=True)


@router.patch("/{event_id}")
async def update_event(
    event_id: UUID,
    payload: EventCampaignUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(EVENTS_PERM),
):
    ev = (await db.execute(select(EventCampaign).where(EventCampaign.id == event_id))).scalars().first()
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found")

    data = payload.model_dump(exclude_unset=True)
    if "slug" in data and data["slug"]:
        new_slug = _slugify(data["slug"])
        if new_slug != ev.slug:
            dup = (
                await db.execute(
                    select(EventCampaign.id).where(EventCampaign.slug == new_slug, EventCampaign.id != event_id)
                )
            ).scalar()
            if dup:
                raise HTTPException(status_code=400, detail=f"Slug '/events/{new_slug}' is already in use.")
        data["slug"] = new_slug

    if "highlights_json" in data and data["highlights_json"] is not None:
        data["highlights_json"] = [
            h.model_dump() if hasattr(h, "model_dump") else h for h in data["highlights_json"]
        ]
    if "email_body_html" in data and data["email_body_html"] is not None:
        data["email_body_html"] = sanitize_html(data["email_body_html"])

    for k, v in data.items():
        setattr(ev, k, v)

    await log_audit(db, current_user, "EVENT_UPDATED", "event", ev.id, {"title": ev.title, "slug": ev.slug})
    await db.commit()
    regs = (await db.execute(select(EventRegistration).where(EventRegistration.event_id == ev.id))).scalars().all()
    return _serialize_event(ev, regs, include_secret_links=True)


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_event(
    event_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(EVENTS_PERM),
):
    ev = (await db.execute(select(EventCampaign).where(EventCampaign.id == event_id))).scalars().first()
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found")
    await db.delete(ev)
    await log_audit(db, current_user, "EVENT_DELETED", "event", event_id, {"title": ev.title, "slug": ev.slug})
    await db.commit()


@router.get("/{event_id}/registrations")
async def list_event_registrations(
    event_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(EVENTS_PERM),
):
    regs = (
        await db.execute(
            select(EventRegistration)
            .options(
                selectinload(EventRegistration.referrer_user),
                selectinload(EventRegistration.external_referrer),
            )
            .where(EventRegistration.event_id == event_id)
            .order_by(EventRegistration.created_at.desc())
        )
    ).scalars().all()
    return [_serialize_registration(r) for r in regs]


@router.patch("/registrations/{reg_id}/verify")
async def verify_event_registration(
    reg_id: UUID,
    payload: VerifyRegistrationRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(EVENTS_VERIFY_PERM),
):
    reg = (
        await db.execute(
            select(EventRegistration)
            .options(
                selectinload(EventRegistration.event),
                selectinload(EventRegistration.referrer_user),
                selectinload(EventRegistration.external_referrer),
            )
            .where(EventRegistration.id == reg_id)
        )
    ).scalars().first()
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")

    reg.payment_status = payload.status
    reg.verified_by_id = current_user.id
    reg.verified_at = datetime.now(timezone.utc)
    if payload.notes is not None:
        reg.notes = payload.notes

    email_status = None
    if payload.status == "verified" and payload.send_email and reg.event:
        ev = reg.event
        subject = ev.email_subject or f"Payment Confirmed — Access to {ev.title}"
        html = _build_event_email_html(ev, reg.full_name, pending_payment=False)
        email_status, provider_resp = await dispatch_nodemailer(reg.email, subject, html)
        db.add(
            EmailLog(
                recipient_email=reg.email,
                recipient_name=reg.full_name,
                subject=subject,
                body_html=html,
                category="event_confirmation",
                status=email_status,
                provider_response=provider_resp,
                sent_by_id=current_user.id,
            )
        )

    await log_audit(
        db,
        current_user,
        "EVENT_REGISTRATION_VERIFIED",
        "event_registration",
        reg.id,
        {"status": payload.status, "email": reg.email},
    )
    await db.commit()
    return {**_serialize_registration(reg), "email_status": email_status}


@router.post("/{event_id}/registrations", status_code=status.HTTP_201_CREATED)
async def admin_create_event_registration(
    event_id: UUID,
    payload: AdminEventRegistrationCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(EVENTS_PERM),
):
    """Allow admins to manually add a participant to an event list."""
    ev = (await db.execute(select(EventCampaign).where(EventCampaign.id == event_id))).scalars().first()
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found")

    staff_ref, ext_ref = await resolve_referral_code(db, payload.referral_code_used)
    reg = EventRegistration(
        event_id=ev.id,
        full_name=payload.full_name.strip(),
        email=payload.email.strip().lower(),
        phone=(payload.phone or "").strip() or None,
        occupation=(payload.occupation or "").strip() or None,
        heard_from=(payload.heard_from or "").strip() or None,
        referral_code_used=(
            staff_ref.referral_code
            if staff_ref
            else (ext_ref.referral_code if ext_ref else ((payload.referral_code_used or "").strip().upper() or None))
        ),
        referrer_user_id=staff_ref.id if staff_ref else None,
        external_referrer_id=ext_ref.id if ext_ref else None,
        referred_by_text=(payload.referred_by_text or "").strip() or None,
        payment_status=payload.payment_status,
        amount_paid=float(payload.amount_paid or 0.0),
        notes=(payload.notes or "").strip() or None,
    )
    db.add(reg)
    await db.flush()
    await log_audit(db, current_user, "EVENT_PARTICIPANT_ADDED", "event_registration", reg.id, {"email": reg.email})
    await db.commit()

    loaded = (
        await db.execute(
            select(EventRegistration)
            .options(selectinload(EventRegistration.referrer_user), selectinload(EventRegistration.external_referrer))
            .where(EventRegistration.id == reg.id)
        )
    ).scalars().first()
    return _serialize_registration(loaded)


@router.patch("/registrations/{reg_id}")
async def admin_update_event_registration(
    reg_id: UUID,
    payload: AdminEventRegistrationUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(EVENTS_PERM),
):
    """Edit participant details, referrer attribution, notes, or status (e.g. mark cancelled to free a slot)."""
    reg = (
        await db.execute(
            select(EventRegistration)
            .options(selectinload(EventRegistration.referrer_user), selectinload(EventRegistration.external_referrer))
            .where(EventRegistration.id == reg_id)
        )
    ).scalars().first()
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")

    data = payload.model_dump(exclude_unset=True)
    if "email" in data and data["email"]:
        data["email"] = data["email"].strip().lower()
    if "referral_code_used" in data:
        raw_code = (data["referral_code_used"] or "").strip().upper() or None
        staff_ref, ext_ref = await resolve_referral_code(db, raw_code)
        reg.referrer_user_id = staff_ref.id if staff_ref else None
        reg.external_referrer_id = ext_ref.id if ext_ref else None
        data["referral_code_used"] = (
            staff_ref.referral_code if staff_ref else (ext_ref.referral_code if ext_ref else raw_code)
        )

    for k, v in data.items():
        setattr(reg, k, v)

    await log_audit(
        db,
        current_user,
        "EVENT_PARTICIPANT_UPDATED",
        "event_registration",
        reg.id,
        {"email": reg.email, "status": reg.payment_status},
    )
    await db.commit()
    loaded = (
        await db.execute(
            select(EventRegistration)
            .options(selectinload(EventRegistration.referrer_user), selectinload(EventRegistration.external_referrer))
            .where(EventRegistration.id == reg.id)
        )
    ).scalars().first()
    return _serialize_registration(loaded)


@router.delete("/registrations/{reg_id}", status_code=status.HTTP_204_NO_CONTENT)
async def admin_delete_event_registration(
    reg_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(EVENTS_PERM),
):
    """Delete a duplicate/withdrawn participant record and free up their event slot."""
    reg = (await db.execute(select(EventRegistration).where(EventRegistration.id == reg_id))).scalars().first()
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")
    await log_audit(db, current_user, "EVENT_PARTICIPANT_DELETED", "event_registration", reg_id, {"email": reg.email})
    await db.delete(reg)
    await db.commit()


@router.post("/{event_id}/blast")
async def blast_event_registrants(
    event_id: UUID,
    payload: EventBlastRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(EVENTS_PERM),
):
    """Send an HTML-sanitized email update/reminder to registrants of a specific event/campaign."""
    ev = (await db.execute(select(EventCampaign).where(EventCampaign.id == event_id))).scalars().first()
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found")

    stmt = select(EventRegistration).where(EventRegistration.event_id == event_id)
    if payload.audience != "all":
        stmt = stmt.where(EventRegistration.payment_status == payload.audience)
    else:
        stmt = stmt.where(EventRegistration.payment_status.notin_(["rejected", "cancelled"]))

    regs = (await db.execute(stmt)).scalars().all()
    if not regs:
        raise HTTPException(status_code=400, detail="No matching registrants to email.")

    safe_blast_html = sanitize_html(payload.body_html)
    results = []
    for r in regs:
        st, resp = await dispatch_nodemailer(r.email, payload.subject, safe_blast_html)
        db.add(
            EmailLog(
                recipient_email=r.email,
                recipient_name=r.full_name,
                subject=payload.subject,
                body_html=safe_blast_html,
                category="event_blast",
                status=st,
                provider_response=resp,
                sent_by_id=current_user.id,
            )
        )
        results.append({"email": r.email, "status": st})

    await log_audit(
        db,
        current_user,
        "EVENT_EMAIL_BLAST",
        "event",
        ev.id,
        {"count": len(results), "audience": payload.audience, "subject": payload.subject},
    )
    await db.commit()
    return {"sent_count": sum(1 for x in results if x["status"] == "sent"), "total": len(results), "results": results}
