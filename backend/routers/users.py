from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.database import get_db
from core.security import get_password_hash, get_current_user
from models.all import User, Role
from schemas.users import UserCreate, UserResponse

router = APIRouter()


@router.post("/", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(user: UserCreate, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == user.email))
    if result.scalars().first():
        raise HTTPException(status_code=400, detail="Email already registered")

    hashed_password = get_password_hash(user.password)
    new_user = User(
        email=user.email,
        full_name=user.full_name,
        hashed_password=hashed_password,
        role_id=user.role_id,
        referral_code=user.referral_code,
        phone=user.phone,
        department=user.department,
    )
    db.add(new_user)
    await db.commit()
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
        role_name=None,
        permissions={},
    )


@router.get("/me", response_model=UserResponse)
async def read_users_me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(User).options(selectinload(User.role)).where(User.id == current_user.id)
    )
    user = result.scalars().first()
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
    )
