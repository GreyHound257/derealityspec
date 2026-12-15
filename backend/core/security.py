import hashlib
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import UUID
import jwt
from passlib.context import CryptContext
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import joinedload
from core.config import SECRET_KEY  # noqa: F401
from core.database import get_db
from core.rate_limit import get_client_ip
from models.all import Role, User, UserSession

ALGORITHM = "HS256"
IDLE_TIMEOUT_PRIVILEGED_MINUTES = 15
IDLE_TIMEOUT_STANDARD_MINUTES = 30
ABSOLUTE_LIFETIME_PRIVILEGED_HOURS = 12
ABSOLUTE_LIFETIME_STANDARD_HOURS = 24
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24

PRIVILEGED_PERMISSIONS = {
    "super_admin",
    "admin_manager",
    "director",
    "human_resources",
    "head_of_department",
    "can_manage_accounts",
    "approve_payments",
    "payment_authorization",
    "can_manage_payments",
    "can_manage_estates",
    "can_manage_cms",
    "can_manage_crm",
    "can_manage_letters",
    "can_manage_users",
    "can_manage_roles",
    "can_manage_staff",
    "can_manage_settings",
    "can_manage_events",
    "can_view_audit",
    "can_revoke_plot",
}

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)


def hash_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def get_user_permissions(user: User) -> dict[str, bool]:
    if not user or not user.role or not isinstance(user.role.permissions, dict):
        return {}
    return {k: bool(v) for k, v in user.role.permissions.items()}


def get_role_rank(role_name: str | None, permissions: dict | None = None) -> int:
    """Compute numeric hierarchy rank so Super Admin / CEO / MD / ED outrank lower roles."""
    perms = permissions if isinstance(permissions, dict) else {}
    name = (role_name or "").strip().lower()

    if perms.get("admin_manager") or perms.get("super_admin") or name in ("super admin", "superadmin", "admin", "administrator"):
        return 100
    if re.search(r"\b(ceo|md|chief executive|managing director)\b", name):
        return 90
    if perms.get("director") or re.search(r"\b(ed|executive director|director)\b", name):
        return 80
    if perms.get("human_resources") or perms.get("head_of_department") or perms.get("can_manage_accounts"):
        return 60
    if (
        perms.get("approve_payments")
        or perms.get("payment_authorization")
        or perms.get("can_manage_estates")
        or perms.get("can_manage_cms")
    ):
        return 40
    return 20 if role_name else 0


def is_privileged_user(role_name: Optional[str], permissions: Optional[dict]) -> bool:
    """Privileged/financial/admin accounts get strict 15-minute server-side idle timeout."""
    perms = permissions if isinstance(permissions, dict) else {}
    if get_role_rank(role_name, perms) >= 40:
        return True
    return any(bool(perms.get(k)) for k in PRIVILEGED_PERMISSIONS)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str):
    try:
        return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.PyJWTError:
        return None


def _verify_csrf_for_cookie_auth(request: Request) -> None:
    """Enforce double-submit CSRF validation on cookie-authenticated unsafe HTTP requests."""
    if request.method.upper() in {"GET", "HEAD", "OPTIONS"}:
        return
    if request.headers.get("authorization", "").lower().startswith("bearer "):
        return
    if not request.cookies.get("access_token"):
        return
    csrf_cookie = request.cookies.get("csrf_token") or ""
    csrf_header = request.headers.get("x-csrf-token") or ""
    if not csrf_cookie or not csrf_header or not secrets.compare_digest(csrf_cookie, csrf_header):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF validation failed. Refresh the page and try again.",
        )


async def create_user_session(db: AsyncSession, user: User, request: Request) -> tuple[UserSession, str, str]:
    """Create a tracked server-side session row and return (session, jwt_token, csrf_token)."""
    role_name = user.role.name if user.role else None
    perms = get_user_permissions(user)
    rank = get_role_rank(role_name, perms)
    privileged = is_privileged_user(role_name, perms)

    idle_minutes = IDLE_TIMEOUT_PRIVILEGED_MINUTES if privileged else IDLE_TIMEOUT_STANDARD_MINUTES
    max_hours = ABSOLUTE_LIFETIME_PRIVILEGED_HOURS if privileged else ABSOLUTE_LIFETIME_STANDARD_HOURS
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(hours=max_hours)

    session = UserSession(
        user_id=user.id,
        role_rank=rank,
        idle_timeout_minutes=idle_minutes,
        last_active_at=now,
        expires_at=expires_at,
        ip_address=get_client_ip(request),
        user_agent=(request.headers.get("user-agent") or "")[:300],
    )
    db.add(session)
    await db.flush()

    token = create_access_token(
        data={
            "sub": str(user.id),
            "sid": str(session.id),
            "jti": secrets.token_hex(12),
        },
        expires_delta=timedelta(hours=max_hours),
    )
    csrf_token = secrets.token_urlsafe(32)
    return session, token, csrf_token


async def revoke_all_user_sessions(db: AsyncSession, user_id: UUID) -> None:
    """Invalidate all active sessions for a user (used on password change/reset or deactivation)."""
    now = datetime.now(timezone.utc)
    result = await db.execute(
        select(UserSession).where(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
    )
    for sess in result.scalars().all():
        sess.revoked_at = now


async def get_current_user(request: Request, db: AsyncSession = Depends(get_db)):
    _verify_csrf_for_cookie_auth(request)

    token = request.cookies.get("access_token") or request.headers.get("authorization")
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )
    if token.lower().startswith("bearer "):
        token = token[7:].strip()

    payload = decode_access_token(token)
    if not payload or "sub" not in payload or "sid" not in payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token",
        )

    try:
        user_id = UUID(str(payload["sub"]))
        session_id = UUID(str(payload["sid"]))
    except ValueError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session identifier")

    sess_res = await db.execute(select(UserSession).where(UserSession.id == session_id, UserSession.user_id == user_id))
    session = sess_res.scalars().first()
    now = datetime.now(timezone.utc)

    if not session or session.revoked_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has been revoked. Please log in again.",
        )

    if session.expires_at and now > session.expires_at:
        session.revoked_at = now
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Maximum session lifetime reached. Please log in again.",
        )

    idle_limit = timedelta(minutes=session.idle_timeout_minutes or IDLE_TIMEOUT_PRIVILEGED_MINUTES)
    if session.last_active_at and (now - session.last_active_at) > idle_limit:
        session.revoked_at = now
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Session timed out after {session.idle_timeout_minutes} minutes of inactivity.",
        )

    result = await db.execute(select(User).options(joinedload(User.role)).where(User.id == user_id))
    user = result.scalars().first()
    if not user or not user.is_active:
        session.revoked_at = now
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or inactive",
        )

    # Background/passive polls must NOT extend idle timeout
    if request.headers.get("x-passive-poll", "") != "1":
        session.last_active_at = now
        await db.flush()

    request.state.session_id = session.id
    request.state.session_idle_minutes = session.idle_timeout_minutes
    request.state.session_expires_at = session.expires_at
    return user


def has_permission(user: User, *required_keys: str) -> bool:
    """Check if user holds admin_manager/Super Admin/top executive override or any required key."""
    perms = get_user_permissions(user)
    role_name = user.role.name if user.role else None
    rank = get_role_rank(role_name, perms)

    if rank >= 100:
        return True
    if rank >= 80 and any(k in ("director", "can_manage_accounts") for k in required_keys):
        return True
    if not required_keys:
        return True
    return any(bool(perms.get(k)) for k in required_keys)


def require_permission(*required_keys: str):
    """FastAPI dependency enforcing at least one RBAC permission key (or Super Admin override)."""
    async def _checker(current_user: User = Depends(get_current_user)) -> User:
        if not has_permission(current_user, *required_keys):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient role permissions for this action.",
            )
        return current_user

    return _checker


def assert_can_manage_account(
    actor: User,
    target_user: User | None = None,
    new_role: Role | None = None,
    is_deactivate: bool = False,
) -> None:
    """Enforce that only Super Admin, CEO/MD/ED/Directors, HR, or account managers manage accounts within their rank."""
    if not has_permission(actor, "admin_manager", "director", "human_resources", "can_manage_accounts"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Super Admin, Executive Leadership (CEO/MD/ED), HR, or Account Managers can manage staff accounts.",
        )

    actor_perms = get_user_permissions(actor)
    actor_rank = get_role_rank(actor.role.name if actor.role else None, actor_perms)

    if target_user is not None:
        if is_deactivate and target_user.id == actor.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot deactivate your own account.",
            )
        target_perms = target_user.role.permissions if target_user.role else {}
        target_rank = get_role_rank(target_user.role.name if target_user.role else None, target_perms)
        if target_rank >= 100 and actor_rank < 100:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only a Super Admin can modify or deactivate a Super Admin account.",
            )
        if target_rank > actor_rank:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You cannot modify or deactivate an account ranked higher than yours.",
            )

    if new_role is not None:
        new_rank = get_role_rank(new_role.name, new_role.permissions)
        if new_rank >= 100 and actor_rank < 100:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only a Super Admin can assign the Super Admin role.",
            )
        if new_rank > actor_rank:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You cannot assign a role ranked higher than your own.",
            )
