import html
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.audit import log_audit
from core.branding import get_brand_settings, wrap_branded_email_html
from core.config import NODEMAILER_API_KEY, NODEMAILER_API_URL
from core.database import get_db
from core.sanitize import sanitize_html
from core.security import get_current_user, has_permission, require_permission
from models.all import Client, CmsSetting, CrmSetting, EmailLog, Payment, PaymentStatus, Plot, PlotStatus, User
from schemas.crm_cms import CrmSettingUpdate, EmailLogResponse, EmailSendRequest

router = APIRouter()

CRM_READ_PERMS = ("can_manage_crm", "can_manage_communications", "messengers", "approve_payments", "admin_manager", "director")
CRM_WRITE_PERMS = ("can_manage_crm", "can_manage_communications", "messengers", "admin_manager", "director")


@router.get("/email/status")
async def get_email_status(
    current_user: User = Depends(require_permission(*CRM_READ_PERMS)),
):
    """Check whether the server-configured Nodemailer API endpoint is reachable and has SMTP credentials configured."""
    target_url = (NODEMAILER_API_URL or "").strip()
    if not target_url:
        return {"url": None, "reachable": False, "smtp_configured": False}
    is_local = "127.0.0.1" in target_url or "localhost" in target_url
    try:
        headers = {"Authorization": f"Bearer {NODEMAILER_API_KEY}"} if NODEMAILER_API_KEY else {}
        async with httpx.AsyncClient(timeout=5.0, trust_env=not is_local) as client:
            resp = await client.get(target_url, headers=headers)
            if resp.status_code < 300:
                data = resp.json()
                return {
                    "configured": bool(data.get("configured")),
                    "reachable": True,
                    "smtp_configured": bool(data.get("configured")),
                }
            return {"reachable": False, "smtp_configured": False}
    except Exception:
        return {"reachable": False, "smtp_configured": False}


async def _dispatch_nodemailer(target_url: str, recipient: str, subject: str, html: str) -> tuple[str, str]:
    """Send a single email via configured Nodemailer endpoint and return (status, detail)."""
    if not target_url:
        return "queued", "NODEMAILER_API_URL not configured — saved to outbox log"
    is_local = "127.0.0.1" in target_url or "localhost" in target_url
    try:
        headers = {"Content-Type": "application/json"}
        if NODEMAILER_API_KEY:
            headers["Authorization"] = f"Bearer {NODEMAILER_API_KEY}"
        async with httpx.AsyncClient(timeout=12.0, trust_env=not is_local) as client:
            resp = await client.post(
                target_url,
                json={"to": recipient, "subject": subject, "html": html},
                headers=headers,
            )
            if resp.status_code < 300:
                return "sent", f"HTTP {resp.status_code}"
            return "failed", f"HTTP {resp.status_code}: {resp.text[:200]}"
    except Exception as exc:
        return "failed", str(exc)[:200]


@router.post("/email/send")
async def send_email_via_nodemailer(
    payload: EmailSendRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(*CRM_WRITE_PERMS)),
):
    """Send sanitized emails strictly via server-configured Nodemailer API endpoint (no caller SSRF override)."""
    if not payload.recipients:
        raise HTTPException(status_code=400, detail="At least one recipient email is required")
    if len(payload.recipients) > 200:
        raise HTTPException(status_code=400, detail="Maximum 200 recipients per batch.")
    if payload.nodemailer_url:
        raise HTTPException(status_code=400, detail="Custom nodemailer_url overrides are not permitted.")

    target_url = (NODEMAILER_API_URL or "").strip()
    brand = await get_brand_settings(db)
    badge = {
        "debtor": "Payment Balance Reminder",
        "birthday": "Birthday Greetings",
        "manual": "Official Communication",
    }.get((payload.category or "").lower(), "Official Communication")
    safe_body = wrap_branded_email_html(brand, payload.body_html, badge_label=badge)
    logs_created = []

    for recipient in payload.recipients:
        dispatch_status, provider_resp = await _dispatch_nodemailer(
            target_url, recipient.strip(), payload.subject, safe_body
        )

        log_entry = EmailLog(
            recipient_email=recipient.strip(),
            subject=payload.subject,
            body_html=safe_body,
            category=payload.category,
            status=dispatch_status,
            provider_response=provider_resp,
            sent_by_id=current_user.id,
        )
        db.add(log_entry)
        logs_created.append({"email": recipient.strip(), "status": dispatch_status, "detail": provider_resp})

    await log_audit(
        db,
        current_user,
        "EMAIL_DISPATCHED",
        "email",
        None,
        {"count": len(payload.recipients), "subject": payload.subject, "category": payload.category},
    )
    await db.commit()

    return {
        "configured": bool(target_url),
        "results": logs_created,
    }


@router.get("/email/logs", response_model=List[EmailLogResponse])
async def list_email_logs(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(*CRM_READ_PERMS)),
):
    res = await db.execute(select(EmailLog).order_by(EmailLog.created_at.desc()).limit(100))
    return res.scalars().all()


@router.get("/settings")
async def get_crm_settings(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(*CRM_READ_PERMS, "can_manage_settings")),
):
    res = await db.execute(select(CrmSetting))
    return {s.key: s.value for s in res.scalars().all()}


@router.put("/settings/{key}")
async def update_crm_setting(
    key: str,
    payload: CrmSettingUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission("can_manage_crm", "can_manage_settings", "admin_manager", "director")),
):
    res = await db.execute(select(CrmSetting).where(CrmSetting.key == key))
    setting = res.scalars().first()
    if setting:
        setting.value = payload.value
    else:
        setting = CrmSetting(key=key, value=payload.value)
        db.add(setting)

    await log_audit(db, current_user, "CRM_SETTING_UPDATED", "crm", key, {})
    await db.commit()
    return {"key": key, "value": setting.value}


@router.get("/birthdays")
async def list_birthday_clients(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(*CRM_READ_PERMS)),
):
    """Clients with DOB matching the current month (like the Birthday CRM view)."""
    current_month = f"-{date.today().month:02d}-"
    res = await db.execute(select(Client).where(Client.dob.isnot(None)))
    clients = res.scalars().all()
    matches = [
        {
            "id": str(c.id),
            "full_name": c.full_name,
            "email": c.email,
            "phone": c.phone,
            "dob": c.dob,
        }
        for c in clients
        if c.dob and current_month in c.dob
    ]
    return matches


@router.post("/debtors/run-warnings")
async def run_debtor_warnings(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Send email warnings for overdue and soon-due accounts (cron-secret OR authorized CRM/finance user)."""
    cron_header = (request.headers.get("x-cron-secret") or "").strip()
    actor: Optional[User] = None
    is_cron_auth = bool(NODEMAILER_API_KEY and cron_header and secrets.compare_digest(cron_header, NODEMAILER_API_KEY))
    if not is_cron_auth:
        actor = await get_current_user(request, db)
        if not has_permission(actor, "can_manage_crm", "approve_payments", "admin_manager", "director"):
            raise HTTPException(status_code=403, detail="Insufficient permissions to trigger debtor warnings.")

    cfg_res = await db.execute(select(CrmSetting).where(CrmSetting.key == "debtors_automation"))
    cfg_row = cfg_res.scalars().first()
    cfg_val = cfg_row.value if cfg_row and isinstance(cfg_row.value, dict) else {}

    cms_res = await db.execute(select(CmsSetting).limit(1))
    cms_row = cms_res.scalars().first()
    notif_prefs = (cms_row.notification_prefs if cms_row and isinstance(cms_row.notification_prefs, dict) else {})
    if cfg_val.get("notify_debtors_on_due_date") is False or notif_prefs.get("email_payment_reminder") is False:
        return {
            "enabled": False,
            "sent_count": 0,
            "queued_count": 0,
            "skipped_already_warned": 0,
            "total_flagged": 0,
            "message": "Debtor email warnings are currently paused in settings.",
        }

    days_before_due = int(cfg_val.get("days_before_due", 7) or 7)
    tpl = cfg_val.get(
        "debtor_reminder_message",
        "Dear {{client_name}}, this is a friendly reminder that your installment balance of {{balance}} for {{plot_number}} ({{estate_name}}) is due on {{due_date}}.",
    )

    today = date.today()
    warn_cutoff = (today + timedelta(days=days_before_due)).isoformat()
    start_of_day = datetime(today.year, today.month, today.day, tzinfo=timezone.utc)

    already_res = await db.execute(
        select(EmailLog.recipient_email, EmailLog.subject).where(
            EmailLog.category == "debtor_warning",
            EmailLog.created_at >= start_of_day,
        )
    )
    already_sent_pairs = {(r[0], r[1]) for r in already_res.all()}

    plots_res = await db.execute(
        select(Plot)
        .options(
            selectinload(Plot.client),
            selectinload(Plot.estate),
            selectinload(Plot.payments),
            selectinload(Plot.installments),
        )
        .where(Plot.client_id.isnot(None), Plot.status != PlotStatus.REVOKED)
    )
    plots = plots_res.scalars().all()
    target_url = (NODEMAILER_API_URL or "").strip()
    brand = await get_brand_settings(db)
    curr = brand.get("currency_symbol") or "₦"

    sent_count = 0
    queued_count = 0
    skipped = 0
    flagged = 0

    for p in plots:
        if not p.client or not p.client.email:
            continue
        net_total = max(0.0, p.total_price - p.discount + p.interest + p.markup)
        paid = sum(pay.amount for pay in p.payments if pay.status == PaymentStatus.APPROVED)
        balance = max(0.0, net_total - paid)
        if balance <= 0:
            continue

        unpaid_insts = sorted([i for i in p.installments if not i.is_paid], key=lambda x: x.due_date)
        if not unpaid_insts:
            continue
        next_inst = unpaid_insts[0]
        if next_inst.due_date > warn_cutoff:
            continue

        flagged += 1
        estate_name = p.estate.name if p.estate else "Estate"
        status_tag = "Overdue Payment Notice" if next_inst.due_date < today.isoformat() else "Upcoming Payment Reminder"
        subject = f"{status_tag} — {estate_name} ({p.plot_number})"

        if (p.client.email, subject) in already_sent_pairs:
            skipped += 1
            continue

        body_text = html.escape(
            tpl.replace("{{client_name}}", p.client.full_name)
            .replace("{{balance}}", f"{curr}{balance:,.2f}")
            .replace("{{monthly_due}}", f"{curr}{next_inst.amount_due:,.2f}")
            .replace("{{plot_number}}", p.plot_number)
            .replace("{{estate_name}}", estate_name)
            .replace("{{due_date}}", next_inst.due_date)
        )
        inner_html = (
            f"<p>{body_text}</p>"
            f"<p><strong>Installment Due:</strong> {curr}{next_inst.amount_due:,.2f} &middot; "
            f"<strong>Total Balance:</strong> {curr}{balance:,.2f}</p>"
        )
        body_html = wrap_branded_email_html(brand, inner_html, badge_label=status_tag)

        dispatch_status, provider_resp = await _dispatch_nodemailer(
            target_url, p.client.email, subject, body_html
        )
        if dispatch_status == "sent":
            sent_count += 1
        elif dispatch_status == "queued":
            queued_count += 1

        db.add(
            EmailLog(
                recipient_email=p.client.email,
                recipient_name=p.client.full_name,
                subject=subject,
                body_html=body_html,
                category="debtor_warning",
                status=dispatch_status,
                provider_response=provider_resp,
                sent_by_id=actor.id if actor else None,
            )
        )
        already_sent_pairs.add((p.client.email, subject))

    await log_audit(
        db,
        actor,
        "DEBTOR_AUTO_WARNINGS_RUN",
        "crm",
        None,
        {
            "flagged": flagged,
            "sent": sent_count,
            "queued": queued_count,
            "skipped": skipped,
        },
    )
    await db.commit()

    return {
        "enabled": True,
        "sent_count": sent_count,
        "queued_count": queued_count,
        "skipped_already_warned": skipped,
        "total_flagged": flagged,
    }
