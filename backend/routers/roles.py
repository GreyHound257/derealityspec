from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from core.database import get_db
from core.security import get_current_user, require_permission, get_role_rank, get_user_permissions
from core.audit import log_audit
from core.seed import ALL_PERMISSION_KEYS, PERMISSION_GROUPS
from models.all import Role, User
from schemas.users import RoleCreate, RoleUpdate, RoleResponse
from typing import Dict, List
from uuid import UUID

router = APIRouter()


def _normalize_permissions(incoming: Dict[str, bool], prev: Dict[str, bool] | None = None) -> Dict[str, bool]:
    """Ensure admin_manager means all permissions enabled, and partial removals clear admin_manager."""
    clean = {k: bool(incoming.get(k, False)) for k in ALL_PERMISSION_KEYS}
    was_admin_mgr = bool((prev or {}).get("admin_manager", False))
    now_admin_mgr = clean.get("admin_manager", False)

    if now_admin_mgr and not was_admin_mgr:
        return {k: True for k in ALL_PERMISSION_KEYS}

    other_keys = [k for k in ALL_PERMISSION_KEYS if k != "admin_manager"]
    if all(clean[k] for k in other_keys):
        clean["admin_manager"] = True
    elif was_admin_mgr and not now_admin_mgr:
        clean["admin_manager"] = False
    elif not all(clean[k] for k in other_keys):
        clean["admin_manager"] = False

    return clean


@router.get("/permission-keys")
async def list_permission_keys(current_user: User = Depends(get_current_user)):
    """Return the full canonical list and grouped categories of RBAC permission toggles."""
    return {"keys": ALL_PERMISSION_KEYS, "groups": PERMISSION_GROUPS}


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
    current_user: User = Depends(require_permission("admin_manager", "director", "can_manage_accounts")),
):
    existing = await db.execute(select(Role).where(Role.name == role.name))
    if existing.scalars().first():
        raise HTTPException(status_code=400, detail="Role name already exists")

    normalized = _normalize_permissions(role.permissions)
    actor_rank = get_role_rank(
        current_user.role.name if current_user.role else None,
        get_user_permissions(current_user),
    )
    new_rank = get_role_rank(role.name, normalized)
    if new_rank >= 100 and actor_rank < 100:
        raise HTTPException(status_code=403, detail="Only a Super Admin can create a full-control Super Admin role.")
    if new_rank > actor_rank:
        raise HTTPException(status_code=403, detail="You cannot create a role ranked higher than your own.")

    new_role = Role(name=role.name, permissions=normalized)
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
    current_user: User = Depends(require_permission("admin_manager", "director", "can_manage_accounts")),
):
    result = await db.execute(select(Role).where(Role.id == role_id))
    role = result.scalars().first()
    if not role:
        raise HTTPException(status_code=404, detail="Role not found")

    actor_rank = get_role_rank(
        current_user.role.name if current_user.role else None,
        get_user_permissions(current_user),
    )
    target_rank = get_role_rank(role.name, role.permissions)
    if target_rank >= 100 and actor_rank < 100:
        raise HTTPException(status_code=403, detail="Only a Super Admin can modify the Super Admin role.")
    if target_rank > actor_rank:
        raise HTTPException(status_code=403, detail="You cannot modify a role ranked higher than your own.")

    if update.name is not None:
        clean_name = update.name.strip()
        if not clean_name:
            raise HTTPException(status_code=400, detail="Role name cannot be empty.")
        dup_role = (
            await db.execute(select(Role.id).where(func.lower(Role.name) == clean_name.lower(), Role.id != role_id))
        ).scalar()
        if dup_role:
            raise HTTPException(status_code=400, detail="Role name already exists")
        role.name = clean_name
    if update.permissions is not None:
        normalized = _normalize_permissions(update.permissions, role.permissions)
        new_rank = get_role_rank(role.name, normalized)
        if new_rank >= 100 and actor_rank < 100:
            raise HTTPException(status_code=403, detail="Only a Super Admin can grant Admin Manager (full control).")
        if new_rank > actor_rank:
            raise HTTPException(status_code=403, detail="You cannot elevate a role above your own organizational rank.")
        role.permissions = normalized

    await log_audit(db, current_user, "ROLE_UPDATED", "role", role.id, {"name": role.name})
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Role name already exists.") from exc
    await db.refresh(role)
    return role
