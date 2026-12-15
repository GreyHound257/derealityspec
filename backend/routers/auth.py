import html
import secrets
from datetime import datetime, timedelta, timezone
from typing import List, Optional
from urllib.parse import urlparse
from uuid import UUID
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.audit import log_audit
from core.config import NODEMAILER_API_KEY, NODEMAILER_API_URL
from core.database import get_db
from core.rate_limit import limit_login, limit_password_reset, limit_public_registration
from core.referrals import resolve_referral_code
from core.sanitize import sanitize_safe_url
from core.security import (
    create_user_session,
    decode_access_token,
    get_current_user,
    get_password_hash,
    hash_reset_token,
    revoke_all_user_sessions,
    verify_password,
)
from models.all import (
    Client,
    ClientStatus,
    EmailLog,
    Estate,
    PasswordResetToken,
    Payment,
    PaymentStatus,
    Plot,
    PlotStatus,
    User,
    UserSession,
)
from schemas.auth import LoginRequest
from schemas.users import validate_password_strength

router = APIRouter()

# Pre-computed dummy bcrypt hash to equalize timing when account email is absent
_DUMMY_BCRYPT_HASH = "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewY5GyYbF9E8o2bK"


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=10, max_length=512)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return validate_password_strength(v)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return validate_password_strength(v)


class ProofReceiptItem(BaseModel):
    url: str = Field(min_length=1, max_length=1000)
    amount: Optional[float] = Field(default=None, gt=0, le=100_000_000_000)
    reference: Optional[str] = Field(default=None, max_length=150)


class PublicClientRegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)
    email: EmailStr
    phone: Optional[str] = Field(default=None, max_length=40)
    address: Optional[str] = Field(default=None, max_length=500)
    referral_code: Optional[str] = Field(default=None, max_length=80)
    referred_by_text: Optional[str] = Field(default=None, max_length=150)
    estate_id: Optional[UUID] = None
    plot_id: Optional[UUID] = None
    purpose: str = Field(default="Land Purchase", max_length=100)
    preferred_size_sqm: Optional[float] = Field(default=None, gt=0, le=10_000_000)
    preferred_package: Optional[str] = Field(default=None, max_length=150)
    amount: Optional[float] = Field(default=None, gt=0, le=100_000_000_000)
    proof_of_receipt_url: Optional[str] = Field(default=None, max_length=1000)
    proof_receipts: Optional[List[ProofReceiptItem]] = None
    payment_method: str = Field(default="Bank Transfer", max_length=64)


def _cookie_security_params(request: Request) -> tuple[bool, str]:
    """Choose secure/samesite cookie flags for local HTTP, same-origin HTTPS proxy, or cross-origin HTTPS."""
    forwarded_proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip().lower()
    is_https = forwarded_proto == "https" or request.url.scheme == "https"
    origin = request.headers.get("origin") or ""
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").lower()
    origin_host = (urlparse(origin).netloc or "").lower() if origin else ""
    is_cross_origin = bool(origin_host and host and origin_host != host)
    if is_https and is_cross_origin:
        return True, "none"
    return is_https, "lax"


def _set_session_cookies(response: Response, request: Request, access_token: str, csrf_token: str, max_age_seconds: int) -> None:
    cookie_secure, cookie_samesite = _cookie_security_params(request)
    response.set_cookie(
        key="access_token",
        value=f"Bearer {access_token}",
        httponly=True,
        max_age=max_age_seconds,
        expires=max_age_seconds,
        samesite=cookie_samesite,
        secure=cookie_secure,
    )
    response.set_cookie(
        key="csrf_token",
        value=csrf_token,
        httponly=False,
        max_age=max_age_seconds,
        expires=max_age_seconds,
        samesite=cookie_samesite,
        secure=cookie_secure,
    )


@router.post("/login", dependencies=[Depends(limit_login)])
async def login(request: Request, response: Response, login_data: LoginRequest, db: AsyncSession = Depends(get_db)):
    email_norm = login_data.email.strip().lower()
    result = await db.execute(
        select(User).options(selectinload(User.role)).where(User.email == email_norm)
    )
    user = result.scalars().first()

    if not user:
        # Equalize bcrypt cost to prevent account email enumeration via timing
        verify_password(login_data.password, _DUMMY_BCRYPT_HASH)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
        )

    if not verify_password(login_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is currently unavailable. Contact an administrator.",
        )

    session, access_token, csrf_token = await create_user_session(db, user, request)
    max_age = int((session.expires_at - datetime.now(timezone.utc)).total_seconds())
    _set_session_cookies(response, request, access_token, csrf_token, max_age)

    await log_audit(db, user, "USER_LOGIN", "user", user.id, {"email": user.email, "session_id": str(session.id)})
    await db.commit()

    return {
        "message": "Login successful",
        "idle_timeout_minutes": session.idle_timeout_minutes,
        "expires_at": session.expires_at.isoformat(),
    }


@router.post("/logout")
async def logout(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    token = request.cookies.get("access_token") or request.headers.get("authorization")
    if token:
        if token.lower().startswith("bearer "):
            token = token[7:].strip()
        payload = decode_access_token(token)
        if payload and payload.get("sid"):
            try:
                sid = UUID(str(payload["sid"]))
                sess = (await db.execute(select(UserSession).where(UserSession.id == sid))).scalars().first()
                if sess and sess.revoked_at is None:
                    sess.revoked_at = datetime.now(timezone.utc)
                    await db.commit()
            except ValueError:
                pass

    cookie_secure, cookie_samesite = _cookie_security_params(request)
    response.delete_cookie(key="access_token", httponly=True, samesite=cookie_samesite, secure=cookie_secure)
    response.delete_cookie(key="csrf_token", httponly=False, samesite=cookie_samesite, secure=cookie_secure)
    return {"message": "Successfully logged out"}


@router.post("/forgot-password", dependencies=[Depends(limit_password_reset)])
async def forgot_password(payload: ForgotPasswordRequest, db: AsyncSession = Depends(get_db)):
    """Generate a single-use 30-minute password reset token stored hashed and dispatch via email."""
    email_norm = str(payload.email).strip().lower()
    res = await db.execute(select(User).where(User.email == email_norm))
    user = res.scalars().first()
    if not user or not user.is_active:
        return {"message": "If an account exists for that email, a reset link has been sent."}

    # Invalidate any unused prior reset tokens for this user
    now = datetime.now(timezone.utc)
    prior_res = await db.execute(
        select(PasswordResetToken).where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
    )
    for prior in prior_res.scalars().all():
        prior.used_at = now

    raw_token = secrets.token_urlsafe(32)
    token_row = PasswordResetToken(
        user_id=user.id,
        token_hash=hash_reset_token(raw_token),
        expires_at=now + timedelta(minutes=30),
    )
    db.add(token_row)
    await db.flush()

    subject = "De Reality Spec REMS — Password Reset"
    safe_name = html.escape(user.full_name)
    body_html = (
        f"<p>Hello {safe_name},</p>"
        f"<p>Use this single-use 30-minute reset code in the REMS Portal login page to set a new password:</p>"
        f"<p style='font-family:monospace;padding:10px;background:#f3f4f6;border-radius:6px;'>{raw_token}</p>"
        f"<p>If you did not request this reset, please contact an administrator immediately.</p>"
    )

    dispatch_status = "queued"
    provider_resp = "NODEMAILER_API_URL not configured"
    if NODEMAILER_API_URL and NODEMAILER_API_KEY:
        try:
            headers = {
                "Content-Type": "application/json",
                "Authorization": f"Bearer {NODEMAILER_API_KEY}",
            }
            async with httpx.AsyncClient(timeout=12.0) as client:
                r = await client.post(
                    NODEMAILER_API_URL,
                    json={"to": user.email, "subject": subject, "html": body_html},
                    headers=headers,
                )
                dispatch_status = "sent" if r.status_code < 300 else "failed"
                provider_resp = f"HTTP {r.status_code}"
        except Exception as exc:
            dispatch_status = "failed"
            provider_resp = str(exc)[:200]
    elif NODEMAILER_API_URL:
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                r = await client.post(
                    NODEMAILER_API_URL,
                    json={"to": user.email, "subject": subject, "html": body_html},
                    headers={"Content-Type": "application/json"},
                )
                dispatch_status = "sent" if r.status_code < 300 else "failed"
                provider_resp = f"HTTP {r.status_code}"
        except Exception as exc:
            dispatch_status = "failed"
            provider_resp = str(exc)[:200]

    db.add(
        EmailLog(
            recipient_email=user.email,
            recipient_name=user.full_name,
            subject=subject,
            body_html="(password reset token dispatched)",
            category="password_reset",
            status=dispatch_status,
            provider_response=provider_resp,
            sent_by_id=user.id,
        )
    )
    await log_audit(db, user, "PASSWORD_RESET_REQUESTED", "user", user.id, {"email": user.email})
    await db.commit()

    return {
        "message": "If an account exists for that email, reset instructions have been sent.",
        "email_configured": bool(NODEMAILER_API_URL),
    }


@router.post("/reset-password", dependencies=[Depends(limit_password_reset)])
async def reset_password(payload: ResetPasswordRequest, db: AsyncSession = Depends(get_db)):
    """Verify single-use reset token, update password, and revoke all existing sessions."""
    token_hash = hash_reset_token(payload.token.strip())
    now = datetime.now(timezone.utc)

    tok_res = await db.execute(
        select(PasswordResetToken)
        .where(PasswordResetToken.token_hash == token_hash)
        .with_for_update()
    )
    tok = tok_res.scalars().first()
    if not tok or tok.used_at is not None or now > tok.expires_at:
        raise HTTPException(status_code=400, detail="Invalid or expired password reset token.")

    res = await db.execute(select(User).where(User.id == tok.user_id))
    user = res.scalars().first()
    if not user or not user.is_active:
        raise HTTPException(status_code=400, detail="Invalid or expired password reset token.")

    tok.used_at = now
    user.hashed_password = get_password_hash(payload.new_password)
    await revoke_all_user_sessions(db, user.id)
    await log_audit(db, user, "PASSWORD_RESET_COMPLETED", "user", user.id, {"email": user.email})
    await db.commit()
    return {"message": "Password has been reset successfully. You may now sign in."}


@router.post("/change-password")
async def change_password(
    request: Request,
    response: Response,
    payload: ChangePasswordRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Allow an authenticated portal user to change their own password and rotate all sessions."""
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")

    current_user.hashed_password = get_password_hash(payload.new_password)
    await revoke_all_user_sessions(db, current_user.id)

    # Rotate fresh session for the current browser while revoking every other session
    new_session, access_token, csrf_token = await create_user_session(db, current_user, request)
    max_age = int((new_session.expires_at - datetime.now(timezone.utc)).total_seconds())
    _set_session_cookies(response, request, access_token, csrf_token, max_age)

    await log_audit(db, current_user, "PASSWORD_CHANGED", "user", current_user.id, {"email": current_user.email})
    await db.commit()
    return {"message": "Password changed successfully."}


@router.post("/register-client", status_code=status.HTTP_201_CREATED, dependencies=[Depends(limit_public_registration)])
async def register_public_client(
    payload: PublicClientRegisterRequest,
    db: AsyncSession = Depends(get_db),
):
    """Public two-step client onboarding with inquiry or required multi-receipt proof-of-transfer."""
    receipts: List[ProofReceiptItem] = list(payload.proof_receipts or [])
    if not receipts and payload.proof_of_receipt_url:
        receipts = [ProofReceiptItem(url=payload.proof_of_receipt_url, amount=payload.amount)]

    for rec in receipts:
        safe_url = sanitize_safe_url(rec.url, allow_relative=True)
        if not safe_url:
            raise HTTPException(status_code=400, detail="Invalid proof-of-receipt URL.")
        rec.url = safe_url

    is_inquiry = payload.purpose.strip().lower().startswith("inquiry")
    if not is_inquiry and not receipts:
        raise HTTPException(
            status_code=400,
            detail="Proof of Transfer receipt is required for land purchases and deposits.",
        )

    email_norm = str(payload.email).strip().lower()
    existing = await db.execute(select(Client).where(Client.email == email_norm))
    client = existing.scalars().first()

    staff_ref, ext_ref = await resolve_referral_code(db, payload.referral_code)
    referred_by_id = staff_ref.id if staff_ref else None
    external_referrer_id = ext_ref.id if ext_ref else None
    typed_referrer = (payload.referred_by_text or "").strip() or None

    has_payment = not is_inquiry and len(receipts) > 0
    if not client:
        client = Client(
            full_name=payload.full_name.strip(),
            email=email_norm,
            phone=payload.phone.strip() if payload.phone else None,
            address=payload.address.strip() if payload.address else None,
            referred_by_id=referred_by_id,
            external_referrer_id=external_referrer_id,
            referred_by_text=typed_referrer,
            estate_id=payload.estate_id,
            status=ClientStatus.PENDING_PAYMENT if has_payment else ClientStatus.REGISTERED,
        )
        db.add(client)
        await db.flush()
    else:
        # Never overwrite verified contact details on an existing client via unauthenticated email match
        if not client.phone and payload.phone:
            client.phone = payload.phone.strip()
        if not client.address and payload.address:
            client.address = payload.address.strip()
        if not client.estate_id and payload.estate_id:
            client.estate_id = payload.estate_id
        if referred_by_id and not client.referred_by_id:
            client.referred_by_id = referred_by_id
        if external_referrer_id and not client.external_referrer_id:
            client.external_referrer_id = external_referrer_id
        if typed_referrer and not client.referred_by_text:
            client.referred_by_text = typed_referrer
        if has_payment and client.status == ClientStatus.REGISTERED:
            client.status = ClientStatus.PENDING_PAYMENT

    estate_name = None
    if payload.estate_id:
        est_res = await db.execute(select(Estate.name).where(Estate.id == payload.estate_id))
        estate_name = est_res.scalar()

    if payload.plot_id:
        plot_res = await db.execute(
            select(Plot).where(Plot.id == payload.plot_id).with_for_update()
        )
        plot = plot_res.scalars().first()
        if not plot:
            raise HTTPException(status_code=404, detail="Selected plot not found")
        if plot.status != PlotStatus.AVAILABLE or (plot.client_id is not None and plot.client_id != client.id):
            raise HTTPException(
                status_code=409,
                detail="Selected plot is no longer available. Please contact sales for an alternate allocation.",
            )
        plot.client_id = client.id
        if has_payment:
            plot.status = PlotStatus.PENDING

    payment_ids: List[str] = []
    if has_payment:
        total_amount = float(payload.amount or 0.0)
        explicit_sum = sum(float(r.amount or 0.0) for r in receipts)
        missing_amt_count = sum(1 for r in receipts if not r.amount or r.amount <= 0)
        fallback_per_receipt = (
            round(max(0.0, total_amount - explicit_sum) / missing_amt_count, 2)
            if missing_amt_count > 0
            else 0.0
        )

        size_label = (
            payload.preferred_package
            or (f"{int(payload.preferred_size_sqm)} SQM" if payload.preferred_size_sqm else "Standard Size")
        )
        desc_parts = [payload.purpose]
        if estate_name:
            desc_parts.append(estate_name)
        if size_label:
            desc_parts.append(size_label)
        base_desc = " · ".join(desc_parts)

        for idx, rec in enumerate(receipts, start=1):
            rec_amt = float(rec.amount) if rec.amount and rec.amount > 0 else fallback_per_receipt
            if rec_amt <= 0 and len(receipts) == 1 and total_amount > 0:
                rec_amt = total_amount
            if rec_amt <= 0:
                raise HTTPException(
                    status_code=400,
                    detail=f"Please enter a positive transferred amount for receipt #{idx}.",
                )
            ref_suffix = f" [Ref: {rec.reference}]" if rec.reference else ""
            receipt_tag = f" (Transfer #{idx}/{len(receipts)})" if len(receipts) > 1 else ""
            payment = Payment(
                plot_id=payload.plot_id,
                client_id=client.id,
                amount=rec_amt,
                payment_method=payload.payment_method,
                bank_description=f"{base_desc}{receipt_tag}{ref_suffix}"[:490],
                proof_of_receipt_url=rec.url,
                status=PaymentStatus.PENDING,
            )
            db.add(payment)
            await db.flush()
            payment_ids.append(str(payment.id))

    await log_audit(
        db,
        None,
        "PUBLIC_CLIENT_REGISTERED",
        "client",
        client.id,
        {
            "email": client.email,
            "purpose": payload.purpose,
            "preferred_size_sqm": payload.preferred_size_sqm,
            "referral_code": payload.referral_code,
            "payment_ids": payment_ids,
        },
    )
    await db.commit()

    return {
        "message": "Registration received successfully",
        "client_id": str(client.id),
        "payment_id": payment_ids[0] if payment_ids else None,
        "payment_ids": payment_ids,
        "status": client.status.value,
    }
