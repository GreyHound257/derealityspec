import re
import secrets
from typing import Optional
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from core.audit import log_audit
from core.database import get_db
from core.sanitize import sanitize_safe_url
from core.security import get_current_user, require_permission
from models.all import ShortLink, User

router = APIRouter()

SHORT_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"
SHORT_LINK_PERM = require_permission(
    "can_manage_events", "can_manage_cms", "can_manage_crm", "marketer", "admin_manager", "director"
)


class ShortLinkCreate(BaseModel):
    target_path: str
    code: Optional[str] = None
    label: Optional[str] = None
    event_id: Optional[UUID] = None
    reuse_existing: bool = True


class ShortLinkUpdate(BaseModel):
    label: Optional[str] = None
    is_active: Optional[bool] = None
    target_path: Optional[str] = None


def _clean_code(raw: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]", "", (raw or "").strip()).strip("-_")


def _normalize_target(raw: str) -> str:
    t = (raw or "").strip()
    if not t:
        raise HTTPException(status_code=400, detail="Target path or URL is required.")
    # Reject explicit non-HTTP URL schemes (e.g. javascript:, data:, vbscript:) before path normalization
    if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", t) and not t.lower().startswith(("http://", "https://")):
        raise HTTPException(status_code=400, detail="Unsafe or invalid short link target URL scheme.")
    candidate = t if t.startswith(("http://", "https://", "/")) else ("/" + t.lstrip("/"))
    safe = sanitize_safe_url(candidate, allow_relative=True)
    if not safe:
        raise HTTPException(status_code=400, detail="Unsafe or invalid short link target URL.")
    return safe


async def _generate_short_code(db: AsyncSession) -> str:
    for _ in range(25):
        candidate = "".join(secrets.choice(SHORT_ALPHABET) for _ in range(6))
        hit = (
            await db.execute(select(ShortLink.id).where(func.lower(ShortLink.code) == candidate.lower()))
        ).scalar()
        if not hit:
            return candidate
    raise HTTPException(status_code=500, detail="Could not generate unique short code")


def _serialize_short_link(s: ShortLink) -> dict:
    return {
        "id": str(s.id),
        "code": s.code,
        "short_path": f"/s/{s.code}",
        "target_path": s.target_path,
        "label": s.label,
        "event_id": str(s.event_id) if s.event_id else None,
        "clicks": s.clicks,
        "is_active": s.is_active,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }


@router.get("/public/{code}")
async def resolve_short_link(code: str, db: AsyncSession = Depends(get_db)):
    """Public resolver for /s/<code> short URLs; increments click counter."""
    clean = _clean_code(code)
    if not clean:
        raise HTTPException(status_code=404, detail="Short link not found")
    link = (
        await db.execute(
            select(ShortLink).where(
                func.lower(ShortLink.code) == clean.lower(),
                ShortLink.is_active.is_(True),
            )
        )
    ).scalars().first()
    if not link:
        raise HTTPException(status_code=404, detail="Short link not found")
    link.clicks = (link.clicks or 0) + 1
    await db.commit()
    return {"code": link.code, "target_path": link.target_path}


@router.get("/")
async def list_short_links(
    event_id: Optional[UUID] = Query(None),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = select(ShortLink).order_by(ShortLink.created_at.desc())
    if event_id:
        stmt = stmt.where(ShortLink.event_id == event_id)
    rows = (await db.execute(stmt)).scalars().all()
    return [_serialize_short_link(r) for r in rows]


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_short_link(
    payload: ShortLinkCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(SHORT_LINK_PERM),
):
    target = _normalize_target(payload.target_path)
    custom = _clean_code(payload.code or "")

    if not custom and payload.reuse_existing:
        existing = (
            await db.execute(
                select(ShortLink)
                .where(ShortLink.target_path == target, ShortLink.is_active.is_(True))
                .order_by(ShortLink.created_at.desc())
            )
        ).scalars().first()
        if existing:
            return _serialize_short_link(existing)

    if custom:
        if len(custom) < 2:
            raise HTTPException(status_code=400, detail="Custom short code must be at least 2 characters.")
        dup = (
            await db.execute(select(ShortLink.id).where(func.lower(ShortLink.code) == custom.lower()))
        ).scalar()
        if dup:
            raise HTTPException(status_code=400, detail=f"Short code '/s/{custom}' is already taken.")
        code = custom
    else:
        code = await _generate_short_code(db)

    link = ShortLink(
        code=code,
        target_path=target,
        label=(payload.label or "").strip() or None,
        event_id=payload.event_id,
        created_by_id=current_user.id,
    )
    db.add(link)
    await db.commit()
    await db.refresh(link)
    return _serialize_short_link(link)


@router.patch("/{link_id}")
async def update_short_link(
    link_id: UUID,
    payload: ShortLinkUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(SHORT_LINK_PERM),
):
    link = (await db.execute(select(ShortLink).where(ShortLink.id == link_id))).scalars().first()
    if not link:
        raise HTTPException(status_code=404, detail="Short link not found")
    data = payload.model_dump(exclude_unset=True)
    if "target_path" in data and data["target_path"] is not None:
        data["target_path"] = _normalize_target(data["target_path"])
    for k, v in data.items():
        setattr(link, k, v)
    await log_audit(db, current_user, "SHORT_LINK_UPDATED", "short_link", link.id, {"code": link.code})
    await db.commit()
    await db.refresh(link)
    return _serialize_short_link(link)


@router.delete("/{link_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_short_link(
    link_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(SHORT_LINK_PERM),
):
    link = (await db.execute(select(ShortLink).where(ShortLink.id == link_id))).scalars().first()
    if not link:
        raise HTTPException(status_code=404, detail="Short link not found")
    await log_audit(db, current_user, "SHORT_LINK_DELETED", "short_link", link.id, {"code": link.code})
    await db.delete(link)
    await db.commit()
