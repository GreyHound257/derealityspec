from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from core.database import get_db
from core.security import get_current_user
from core.audit import log_audit
from core.seed import ALL_PERMISSION_KEYS
from models.all import Role, User
from schemas.users import RoleCreate, RoleUpdate, RoleResponse
from typing import List
from uuid import UUID

router = APIRouter()


@router.get("/permission-keys")
async def list_permission_keys(current_user: User = Depends(get_current_user)):
    """Return the full canonical list of RBAC permission toggles."""
    return {"keys": ALL_PERMISSION_KEYS}


@router.get("/", response_model=List[RoleResponse])
async def list_roles(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Role).order_by(Role.name.asc()))
    return result.scalars().all()


@router.post("/", response_model=RoleResponse, status_code=status.HTTP_201_CREATED)
async def create_role(
    role: RoleCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    existing = await db.execute(select(Role).where(Role.name == role.name))
    if existing.scalars().first():
        raise HTTPException(status_code=400, detail="Role name already exists")

    new_role = Role(name=role.name, permissions=role.permissions)
    db.add(new_role)
    await db.flush()
    await log_audit(db, current_user, "ROLE_CREATED", "role", new_role.id, {"name": role.name})
    await db.commit()
    await db.refresh(new_role)
    return new_role


@router.patch("/{role_id}", response_model=RoleResponse)
async def update_role(
    role_id: UUID,
    update: RoleUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Role).where(Role.id == role_id))
    role = result.scalars().first()
    if not role:
        raise HTTPException(status_code=404, detail="Role not found")

    if update.name is not None:
        role.name = update.name
    if update.permissions is not None:
        role.permissions = update.permissions

    await log_audit(db, current_user, "ROLE_UPDATED", "role", role.id, {"name": role.name})
    await db.commit()
    await db.refresh(role)
    return role
