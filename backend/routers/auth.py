from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr
from typing import Optional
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
)
from core.audit import log_audit
from models.all import User, Client, ClientStatus, Estate, Plot, Payment, PaymentStatus, PlotStatus, EmailLog
from schemas.auth import LoginRequest

router = APIRouter()


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


class PublicClientRegisterRequest(BaseModel):
    full_name: str
    email: EmailStr
    phone: Optional[str] = None
    address: Optional[str] = None
    referral_code: Optional[str] = None
    estate_id: Optional[UUID] = None
    plot_id: Optional[UUID] = None
    amount: Optional[float] = None
    proof_of_receipt_url: Optional[str] = None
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


@router.post("/register-client", status_code=status.HTTP_201_CREATED)
async def register_public_client(
    payload: PublicClientRegisterRequest,
    db: AsyncSession = Depends(get_db),
):
    """Public two-step client/investor registration with optional referral tracking and proof-of-transfer submission."""
    existing = await db.execute(select(Client).where(Client.email == payload.email))
    client = existing.scalars().first()

    referred_by_id = None
    if payload.referral_code:
        ref_res = await db.execute(select(User).where(User.referral_code == payload.referral_code.strip()))
        ref_user = ref_res.scalars().first()
        if ref_user:
            referred_by_id = ref_user.id

    if not client:
        client = Client(
            full_name=payload.full_name,
            email=payload.email,
            phone=payload.phone,
            address=payload.address,
            referred_by_id=referred_by_id,
            estate_id=payload.estate_id,
            status=ClientStatus.PENDING_PAYMENT if payload.proof_of_receipt_url else ClientStatus.REGISTERED,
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
        if payload.proof_of_receipt_url:
            client.status = ClientStatus.PENDING_PAYMENT

    payment_id = None
    if payload.plot_id and payload.amount and payload.amount > 0:
        plot_res = await db.execute(select(Plot).where(Plot.id == payload.plot_id))
        plot = plot_res.scalars().first()
        if not plot:
            raise HTTPException(status_code=404, detail="Selected plot not found")

        plot.client_id = client.id
        if plot.status == PlotStatus.AVAILABLE:
            plot.status = PlotStatus.PENDING

        payment = Payment(
            plot_id=plot.id,
            client_id=client.id,
            amount=payload.amount,
            payment_method=payload.payment_method,
            proof_of_receipt_url=payload.proof_of_receipt_url,
            status=PaymentStatus.PENDING,
        )
        db.add(payment)
        await db.flush()
        payment_id = str(payment.id)

    await log_audit(
        db,
        None,
        "PUBLIC_CLIENT_REGISTERED",
        "client",
        client.id,
        {"email": client.email, "referral_code": payload.referral_code, "payment_id": payment_id},
    )
    await db.commit()

    return {
        "message": "Registration received successfully",
        "client_id": str(client.id),
        "payment_id": payment_id,
        "status": client.status.value,
    }
