from passlib.context import CryptContext
import jwt
import re
from datetime import datetime, timedelta
import os
from fastapi import Depends, HTTPException, status, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import joinedload
from core.database import get_db
from models import User, Role

from core.config import SECRET_KEY  # noqa: F401 – re-exported for other modules
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7 # 1 week

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)

def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def decode_access_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        return payload
    except jwt.PyJWTError:
        return None

async def get_current_user(request: Request, db: AsyncSession = Depends(get_db)):
    token = request.cookies.get("access_token") or request.headers.get("authorization")
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated"
        )

    # Bearer {token}
    try:
        scheme, token = token.split()
        if scheme.lower() != "bearer":
            raise ValueError()
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication credentials",
        )

    payload = decode_access_token(token)
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
        )

    user_id = payload.get("sub")
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
        )

    result = await db.execute(select(User).options(joinedload(User.role)).where(User.id == user_id))
    user = result.scalars().first()

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated",
        )

    return user


def get_user_permissions(user: User) -> dict[str, bool]:
    """Return normalized boolean permissions dictionary for a user's role."""
    if not user or not user.role or not isinstance(user.role.permissions, dict):
        return {}
    return {k: bool(v) for k, v in user.role.permissions.items()}


def get_role_rank(role_name: str | None, permissions: dict | None = None) -> int:
    """Compute numeric hierarchy rank so Super Admin / CEO / MD / ED outrank lower roles."""
    perms = permissions if isinstance(permissions, dict) else {}
    name = (role_name or "").strip().lower()

    if perms.get("admin_manager") or name in ("super admin", "superadmin", "admin", "administrator"):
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
