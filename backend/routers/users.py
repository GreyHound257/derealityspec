from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.audit import log_audit
from core.database import get_db
from core.security import get_password_hash, get_current_user, assert_can_manage_account
from models.all import User, Role
from schemas.users import UserCreate, UserResponse

router = APIRouter()


@router.post("/", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    user: UserCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    target_role = None
    if user.role_id:
        role_res = await db.execute(select(Role).where(Role.id == user.role_id))
        target_role = role_res.scalars().first()
        if not target_role:
            raise HTTPException(status_code=404, detail="Role not found")
    assert_can_manage_account(current_user, new_role=target_role)
    email_norm = str(user.email).strip().lower()
    result = await db.execute(select(User).where(func.lower(User.email) == email_norm))
    if result.scalars().first():
        raise HTTPException(status_code=400, detail="Email already registered")

    clean_ref = (user.referral_code or "").strip().upper() or None
    if clean_ref:
        ref_dup = (await db.execute(select(User.id).where(func.upper(User.referral_code) == clean_ref))).scalar()
        if ref_dup:
            raise HTTPException(status_code=400, detail=f"Referral code '{clean_ref}' is already in use.")

    hashed_password = get_password_hash(user.password)
    new_user = User(
        email=email_norm,
        full_name=user.full_name.strip(),
        hashed_password=hashed_password,
        role_id=user.role_id,
        referral_code=clean_ref,
        phone=user.phone,
        department=user.department,
    )
    db.add(new_user)
    await db.flush()
    await log_audit(
        db,
        current_user,
        "USER_CREATED",
        "user",
        new_user.id,
        {"email": new_user.email, "role_id": str(new_user.role_id) if new_user.role_id else None},
    )
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Email or referral code already exists.") from exc
    await db.refresh(new_user)
    return UserResponse(
        id=new_user.id,
        email=new_user.email,
        full_name=new_user.full_name,
        role_id=new_user.role_id,
        referral_code=new_user.referral_code,
        referred_by_id=new_user.referred_by_id,
        phone=new_user.phone,
        department=new_user.department,
        identities=new_user.identities,
        is_active=new_user.is_active,
        created_at=new_user.created_at,
        role_name=target_role.name if target_role else None,
        permissions=target_role.permissions if target_role else {},
    )


@router.get("/me", response_model=UserResponse)
async def read_users_me(
    request: Request,
    current_user: User = Depends(get_current_user),
):
    user = current_user
    return UserResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role_id=user.role_id,
        role_name=user.role.name if user.role else "Staff",
        permissions=user.role.permissions if user.role else {},
        referral_code=user.referral_code,
        referred_by_id=user.referred_by_id,
        phone=user.phone,
        department=user.department,
        identities=user.identities,
        is_active=user.is_active,
        created_at=user.created_at,
        session_idle_minutes=getattr(request.state, "session_idle_minutes", None),
        session_expires_at=getattr(request.state, "session_expires_at", None),
    )
