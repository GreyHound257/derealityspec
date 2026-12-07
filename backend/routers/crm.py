from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
import httpx
from core.database import get_db
from core.security import get_current_user
from core.config import NODEMAILER_API_URL, NODEMAILER_API_KEY
from core.audit import log_audit
from models.all import EmailLog, CrmSetting, Client, User
from schemas.crm_cms import EmailSendRequest, EmailLogResponse, CrmSettingUpdate
from typing import List
from datetime import date

router = APIRouter()


@router.get("/email/status")
async def get_email_status(current_user: User = Depends(get_current_user)):
    """Check whether the Nodemailer API endpoint is reachable and has SMTP credentials configured."""
    target_url = (NODEMAILER_API_URL or "").strip()
    if not target_url:
        return {"url": None, "reachable": False, "smtp_configured": False}
    is_local = "127.0.0.1" in target_url or "localhost" in target_url
    try:
        async with httpx.AsyncClient(timeout=5.0, trust_env=not is_local) as client:
            resp = await client.get(target_url)
            if resp.status_code < 300:
                data = resp.json()
                return {
                    "url": target_url,
                    "reachable": True,
                    "smtp_configured": bool(data.get("configured")),
                    "smtp_host": data.get("smtp_host"),
                    "from": data.get("from"),
                }
            return {"url": target_url, "reachable": False, "smtp_configured": False}
    except Exception:
        return {"url": target_url, "reachable": False, "smtp_configured": False}


@router.post("/email/send")
async def send_email_via_nodemailer(
    payload: EmailSendRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Send emails via external Nodemailer API endpoint (and log every dispatch)."""
    if not payload.recipients:
        raise HTTPException(status_code=400, detail="At least one recipient email is required")

    target_url = (payload.nodemailer_url or NODEMAILER_API_URL or "").strip()
    is_local = "127.0.0.1" in target_url or "localhost" in target_url
    logs_created = []

    for recipient in payload.recipients:
        dispatch_status = "queued"
        provider_resp = "NODEMAILER_API_URL not configured — saved to outbox log"

        if target_url:
            try:
                headers = {"Content-Type": "application/json"}
                if NODEMAILER_API_KEY:
                    headers["Authorization"] = f"Bearer {NODEMAILER_API_KEY}"
                async with httpx.AsyncClient(timeout=12.0, trust_env=not is_local) as client:
                    resp = await client.post(
                        target_url,
                        json={
                            "to": recipient,
                            "subject": payload.subject,
                            "html": payload.body_html,
                        },
                        headers=headers,
                    )
                    if resp.status_code < 300:
                        dispatch_status = "sent"
                        provider_resp = f"HTTP {resp.status_code}"
                    else:
                        dispatch_status = "failed"
                        provider_resp = f"HTTP {resp.status_code}: {resp.text[:200]}"
            except Exception as exc:
                dispatch_status = "failed"
                provider_resp = str(exc)[:200]

        log_entry = EmailLog(
            recipient_email=recipient,
            subject=payload.subject,
            body_html=payload.body_html,
            category=payload.category,
            status=dispatch_status,
            provider_response=provider_resp,
            sent_by_id=current_user.id,
        )
        db.add(log_entry)
        logs_created.append({"email": recipient, "status": dispatch_status, "detail": provider_resp})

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
    current_user: User = Depends(get_current_user),
):
    res = await db.execute(select(EmailLog).order_by(EmailLog.created_at.desc()).limit(100))
    return res.scalars().all()


@router.get("/settings")
async def get_crm_settings(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    res = await db.execute(select(CrmSetting))
    return {s.key: s.value for s in res.scalars().all()}


@router.put("/settings/{key}")
async def update_crm_setting(
    key: str,
    payload: CrmSettingUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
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
    current_user: User = Depends(get_current_user),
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
