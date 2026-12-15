from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr
from typing import List, Optional
from uuid import UUID
from datetime import timedelta
from urllib.parse import urlparse
import httpx
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from core.database import get_db
from core.config import NODEMAILER_API_URL, NODEMAILER_API_KEY
from core.security import (
    verify_password,
    get_password_hash,
    create_access_token,
    decode_access_token,
    get_current_user,
)
from core.audit import log_audit
from core.referrals import resolve_referral_code
from models.all import User, Client, ClientStatus, Estate, Plot, Payment, PaymentStatus, PlotStatus, EmailLog
from schemas.auth import LoginRequest

router = APIRouter()


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


class ProofReceiptItem(BaseModel):
    url: str
    amount: Optional[float] = None
    reference: Optional[str] = None


class PublicClientRegisterRequest(BaseModel):
    full_name: str
    email: EmailStr
    phone: Optional[str] = None
    address: Optional[str] = None
    referral_code: Optional[str] = None
    referred_by_text: Optional[str] = None
    estate_id: Optional[UUID] = None
    plot_id: Optional[UUID] = None
    purpose: str = "Land Purchase"
    preferred_size_sqm: Optional[float] = None
    preferred_package: Optional[str] = None
    amount: Optional[float] = None
    proof_of_receipt_url: Optional[str] = None
    proof_receipts: Optional[List[ProofReceiptItem]] = None
    payment_method: str = "Bank Transfer"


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


@router.post("/login")
async def login(request: Request, response: Response, login_data: LoginRequest, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == login_data.email))
    user = result.scalars().first()

    if not user or not verify_password(login_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated. Contact an administrator.",
        )

    access_token = create_access_token(data={"sub": str(user.id)})
    cookie_secure, cookie_samesite = _cookie_security_params(request)

    response.set_cookie(
        key="access_token",
        value=f"Bearer {access_token}",
        httponly=True,
        max_age=60 * 24 * 7 * 60,
        expires=60 * 24 * 7 * 60,
        samesite=cookie_samesite,
        secure=cookie_secure,
    )

    await log_audit(db, user, "USER_LOGIN", "user", user.id, {"email": user.email})
    await db.commit()

    return {"message": "Login successful"}


@router.post("/logout")
async def logout(request: Request, response: Response):
    cookie_secure, cookie_samesite = _cookie_security_params(request)
    response.delete_cookie(
        key="access_token",
        httponly=True,
        samesite=cookie_samesite,
        secure=cookie_secure,
    )
    return {"message": "Successfully logged out"}


@router.post("/forgot-password")
async def forgot_password(payload: ForgotPasswordRequest, db: AsyncSession = Depends(get_db)):
    """Generate a 30-minute password reset token and dispatch via Nodemailer API if configured."""
    res = await db.execute(select(User).where(User.email == payload.email))
    user = res.scalars().first()
    if not user:
        return {"message": "If an account exists for that email, a reset link has been sent."}

    reset_token = create_access_token(
        data={"sub": str(user.id), "purpose": "password_reset"},
        expires_delta=timedelta(minutes=30),
    )

    subject = "De Reality Spec REMS — Password Reset"
    body_html = (
        f"<p>Hello {user.full_name},</p>"
        f"<p>Use this 30-minute reset code in the REMS Portal login page to set a new password:</p>"
        f"<p style='font-family:monospace;padding:10px;background:#f3f4f6;border-radius:6px;'>{reset_token}</p>"
    )

    dispatch_status = "queued"
    provider_resp = "NODEMAILER_API_URL not configured — check backend server logs in dev"
    if NODEMAILER_API_URL:
        try:
            headers = {"Content-Type": "application/json"}
            if NODEMAILER_API_KEY:
                headers["Authorization"] = f"Bearer {NODEMAILER_API_KEY}"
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
    else:
        print(f"[DEV PASSWORD RESET] email={user.email} token={reset_token}")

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


@router.post("/reset-password")
async def reset_password(payload: ResetPasswordRequest, db: AsyncSession = Depends(get_db)):
    """Verify reset token and update the user's password."""
    if len(payload.new_password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters long.")

    decoded = decode_access_token(payload.token.strip())
    if not decoded or decoded.get("purpose") != "password_reset":
        raise HTTPException(status_code=400, detail="Invalid or expired password reset token.")

    user_id = decoded.get("sub")
    res = await db.execute(select(User).where(User.id == user_id))
    user = res.scalars().first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.hashed_password = get_password_hash(payload.new_password)
    await log_audit(db, user, "PASSWORD_RESET_COMPLETED", "user", user.id, {"email": user.email})
    await db.commit()
    return {"message": "Password has been reset successfully. You may now sign in."}


@router.post("/change-password")
async def change_password(
    payload: ChangePasswordRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Allow an authenticated portal user to change their own password."""
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")
    if len(payload.new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters long.")

    current_user.hashed_password = get_password_hash(payload.new_password)
    await log_audit(db, current_user, "PASSWORD_CHANGED", "user", current_user.id, {"email": current_user.email})
    await db.commit()
    return {"message": "Password changed successfully."}


@router.post("/register-client", status_code=status.HTTP_201_CREATED)
async def register_public_client(
    payload: PublicClientRegisterRequest,
    db: AsyncSession = Depends(get_db),
):
    """Public two-step client onboarding with inquiry or required multi-receipt proof-of-transfer (allocation happens post-verification)."""
    receipts: List[ProofReceiptItem] = list(payload.proof_receipts or [])
    if not receipts and payload.proof_of_receipt_url:
        receipts = [ProofReceiptItem(url=payload.proof_of_receipt_url, amount=payload.amount)]

    is_inquiry = payload.purpose.strip().lower().startswith("inquiry")
    if not is_inquiry and not receipts:
        raise HTTPException(
            status_code=400,
            detail="Proof of Transfer receipt is required for land purchases and deposits.",
        )

    existing = await db.execute(select(Client).where(Client.email == payload.email))
    client = existing.scalars().first()

    staff_ref, ext_ref = await resolve_referral_code(db, payload.referral_code)
    referred_by_id = staff_ref.id if staff_ref else None
    external_referrer_id = ext_ref.id if ext_ref else None
    typed_referrer = (payload.referred_by_text or "").strip() or None

    has_payment = not is_inquiry and len(receipts) > 0
    if not client:
        client = Client(
            full_name=payload.full_name,
            email=payload.email,
            phone=payload.phone,
            address=payload.address,
            referred_by_id=referred_by_id,
            external_referrer_id=external_referrer_id,
            referred_by_text=typed_referrer,
            estate_id=payload.estate_id,
            status=ClientStatus.PENDING_PAYMENT if has_payment else ClientStatus.REGISTERED,
        )
        db.add(client)
        await db.flush()
    else:
        if payload.phone:
            client.phone = payload.phone
        if payload.address:
            client.address = payload.address
        if payload.estate_id:
            client.estate_id = payload.estate_id
        if referred_by_id and not client.referred_by_id:
            client.referred_by_id = referred_by_id
        if external_referrer_id and not client.external_referrer_id:
            client.external_referrer_id = external_referrer_id
        if typed_referrer and not client.referred_by_text:
            client.referred_by_text = typed_referrer
        if has_payment:
            client.status = ClientStatus.PENDING_PAYMENT

    estate_name = None
    if payload.estate_id:
        est_res = await db.execute(select(Estate.name).where(Estate.id == payload.estate_id))
        estate_name = est_res.scalar()

    if payload.plot_id:
        plot_res = await db.execute(select(Plot).where(Plot.id == payload.plot_id))
        plot = plot_res.scalars().first()
        if not plot:
            raise HTTPException(status_code=404, detail="Selected plot not found")
        plot.client_id = client.id
        if plot.status == PlotStatus.AVAILABLE and has_payment:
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
                    detail=f"Please enter the transferred amount for receipt #{idx}.",
                )
            ref_suffix = f" [Ref: {rec.reference}]" if rec.reference else ""
            receipt_tag = f" (Transfer #{idx}/{len(receipts)})" if len(receipts) > 1 else ""
            payment = Payment(
                plot_id=payload.plot_id,
                client_id=client.id,
                amount=rec_amt,
                payment_method=payload.payment_method,
                bank_description=f"{base_desc}{receipt_tag}{ref_suffix}",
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
