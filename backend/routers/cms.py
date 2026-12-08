from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from core.database import get_db
from core.security import get_current_user, require_permission
from core.audit import log_audit
from models.all import CmsSetting, CmsPage, User
from schemas.crm_cms import CmsSettingsUpdate, CmsPageCreate, CmsPageUpdate, CmsPageSubmission
from uuid import UUID
from datetime import datetime, timezone

router = APIRouter()


@router.get("/public")
async def get_public_cms(db: AsyncSession = Depends(get_db)):
    """Unauthenticated endpoint serving live CMS settings & published pages for the marketing website."""
    s_res = await db.execute(select(CmsSetting).limit(1))
    settings = s_res.scalars().first()
    p_res = await db.execute(select(CmsPage).where(CmsPage.is_published == True).order_by(CmsPage.created_at.asc()))
    pages = p_res.scalars().all()
    return {
        "settings": {
            "company_name": settings.company_name if settings else "De Reality Spec Ltd.",
            "tagline": settings.tagline if settings else "Real Estate | Investment | Property Development",
            "contact_email": settings.contact_email if settings else "invest@derealityspec.com",
            "contact_phone": settings.contact_phone if settings else "+234 801 234 5678",
            "office_address": settings.office_address if settings else "14 Admiralty Way, Lekki Phase 1, Lagos, Nigeria",
            "hero_title": settings.hero_title if settings else "Secure Your Land Today",
            "hero_subtitle": settings.hero_subtitle if settings else "",
            "about_html": settings.about_html if settings else "",
            "services_json": settings.services_json if settings else [],
            "testimonials_json": settings.testimonials_json if settings else [],
        },
        "pages": [
            {"id": str(p.id), "title": p.title, "slug": p.slug, "content_html": p.content_html}
            for p in pages
        ],
    }


@router.get("/settings")
async def get_cms_settings(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    res = await db.execute(select(CmsSetting).limit(1))
    s = res.scalars().first()
    if not s:
        s = CmsSetting()
        db.add(s)
        await db.commit()
        await db.refresh(s)
    return s


@router.put("/settings")
async def update_cms_settings(
    payload: CmsSettingsUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission("can_manage_cms", "content_creator", "admin_manager", "director")),
):
    res = await db.execute(select(CmsSetting).limit(1))
    s = res.scalars().first()
    if not s:
        s = CmsSetting()
        db.add(s)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(s, field, value)
    await log_audit(db, current_user, "CMS_SETTINGS_UPDATED", "cms", s.id, {})
    await db.commit()
    await db.refresh(s)
    return s


@router.get("/pages")
async def list_cms_pages(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    res = await db.execute(select(CmsPage).order_by(CmsPage.created_at.desc()))
    return res.scalars().all()


@router.post("/pages", status_code=status.HTTP_201_CREATED)
async def create_cms_page(
    payload: CmsPageCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission("can_manage_cms", "content_creator", "admin_manager", "director")),
):
    existing = await db.execute(select(CmsPage).where(CmsPage.slug == payload.slug))
    if existing.scalars().first():
        raise HTTPException(status_code=400, detail="Page slug already exists")
    page = CmsPage(**payload.model_dump(), submissions=[])
    db.add(page)
    await db.flush()
    await log_audit(db, current_user, "CMS_PAGE_CREATED", "cms_page", page.id, {"title": page.title})
    await db.commit()
    await db.refresh(page)
    return page


@router.patch("/pages/{page_id}")
async def update_cms_page(
    page_id: UUID,
    payload: CmsPageUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission("can_manage_cms", "content_creator", "admin_manager", "director")),
):
    res = await db.execute(select(CmsPage).where(CmsPage.id == page_id))
    page = res.scalars().first()
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(page, field, value)
    await log_audit(db, current_user, "CMS_PAGE_UPDATED", "cms_page", page.id, {"title": page.title})
    await db.commit()
    await db.refresh(page)
    return page


@router.delete("/pages/{page_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_cms_page(
    page_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission("can_manage_cms", "content_creator", "admin_manager", "director")),
):
    res = await db.execute(select(CmsPage).where(CmsPage.id == page_id))
    page = res.scalars().first()
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")
    await db.delete(page)
    await db.commit()


@router.post("/pages/{slug}/submit")
async def submit_cms_page_form(slug: str, payload: CmsPageSubmission, db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(CmsPage).where(CmsPage.slug == slug))
    page = res.scalars().first()
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")
    subs = list(page.submissions or [])
    subs.append({**payload.model_dump(), "submitted_at": datetime.now(timezone.utc).isoformat()})
    page.submissions = subs
    await db.commit()
    return {"message": "Submission received"}
