from datetime import datetime, timezone
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from core.audit import log_audit
from core.database import get_db
from core.rate_limit import limit_public_submission
from core.sanitize import sanitize_html, sanitize_safe_url
from core.security import require_permission
from models.all import CmsPage, CmsPost, CmsSetting, User
from schemas.crm_cms import (
    CmsPageCreate,
    CmsPageSubmission,
    CmsPageUpdate,
    CmsPostCreate,
    CmsPostUpdate,
    CmsSettingsUpdate,
)

router = APIRouter()

CMS_PERM = require_permission("can_manage_cms", "content_creator", "admin_manager", "director")


@router.get("/public")
async def get_public_cms(db: AsyncSession = Depends(get_db)):
    """Unauthenticated endpoint serving sanitized live CMS settings, published pages, and blog posts."""
    s_res = await db.execute(select(CmsSetting).limit(1))
    settings = s_res.scalars().first()
    p_res = await db.execute(select(CmsPage).where(CmsPage.is_published == True).order_by(CmsPage.created_at.asc()))
    pages = p_res.scalars().all()
    post_res = await db.execute(select(CmsPost).where(CmsPost.is_published == True).order_by(CmsPost.created_at.desc()))
    posts = post_res.scalars().all()
    return {
        "settings": {
            "company_name": settings.company_name if settings else "De Reality Spec Ltd.",
            "tagline": settings.tagline if settings else "Real Estate | Investment | Property Development",
            "contact_email": settings.contact_email if settings else "invest@derealityspec.com",
            "contact_phone": settings.contact_phone if settings else "+234 801 234 5678",
            "office_address": settings.office_address if settings else "14 Admiralty Way, Lekki Phase 1, Lagos, Nigeria",
            "hero_title": settings.hero_title if settings else "Secure Your Land Today",
            "hero_subtitle": settings.hero_subtitle if settings else "",
            "about_html": sanitize_html(settings.about_html) if settings else "",
            "services_json": settings.services_json if settings else [],
            "testimonials_json": settings.testimonials_json if settings else [],
            "sliders_json": settings.sliders_json if settings else [],
            "slider_interval_seconds": settings.slider_interval_seconds if settings and settings.slider_interval_seconds is not None else 6,
            "management_json": settings.management_json if settings else [],
        },
        "pages": [
            {"id": str(p.id), "title": p.title, "slug": p.slug, "content_html": sanitize_html(p.content_html)}
            for p in pages
        ],
        "posts": [
            {
                "id": str(post.id),
                "title": post.title,
                "slug": post.slug,
                "summary": post.summary,
                "content_html": sanitize_html(post.content_html),
                "cover_image_url": post.cover_image_url,
                "created_at": post.created_at.isoformat() if post.created_at else None,
            }
            for post in posts
        ],
    }


@router.get("/settings")
async def get_cms_settings(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(CMS_PERM),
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
    current_user: User = Depends(CMS_PERM),
):
    res = await db.execute(select(CmsSetting).limit(1))
    s = res.scalars().first()
    if not s:
        s = CmsSetting()
        db.add(s)
    updates = payload.model_dump(exclude_unset=True)
    if "about_html" in updates and updates["about_html"] is not None:
        updates["about_html"] = sanitize_html(updates["about_html"])
    for field, value in updates.items():
        setattr(s, field, value)
    await log_audit(db, current_user, "CMS_SETTINGS_UPDATED", "cms", s.id, {})
    await db.commit()
    await db.refresh(s)
    return s


@router.get("/pages")
async def list_cms_pages(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(CMS_PERM),
):
    res = await db.execute(select(CmsPage).order_by(CmsPage.created_at.desc()))
    return res.scalars().all()


@router.post("/pages", status_code=status.HTTP_201_CREATED)
async def create_cms_page(
    payload: CmsPageCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(CMS_PERM),
):
    existing = await db.execute(select(CmsPage).where(CmsPage.slug == payload.slug))
    if existing.scalars().first():
        raise HTTPException(status_code=400, detail="Page slug already exists")
    data = payload.model_dump()
    data["content_html"] = sanitize_html(data.get("content_html"))
    page = CmsPage(**data, submissions=[])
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
    current_user: User = Depends(CMS_PERM),
):
    res = await db.execute(select(CmsPage).where(CmsPage.id == page_id))
    page = res.scalars().first()
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")
    updates = payload.model_dump(exclude_unset=True)
    if "content_html" in updates and updates["content_html"] is not None:
        updates["content_html"] = sanitize_html(updates["content_html"])
    for field, value in updates.items():
        setattr(page, field, value)
    await log_audit(db, current_user, "CMS_PAGE_UPDATED", "cms_page", page.id, {"title": page.title})
    await db.commit()
    await db.refresh(page)
    return page


@router.delete("/pages/{page_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_cms_page(
    page_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(CMS_PERM),
):
    res = await db.execute(select(CmsPage).where(CmsPage.id == page_id))
    page = res.scalars().first()
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")
    await log_audit(db, current_user, "CMS_PAGE_DELETED", "cms_page", page.id, {"title": page.title})
    await db.delete(page)
    await db.commit()


@router.post("/pages/{slug}/submit", dependencies=[Depends(limit_public_submission)])
async def submit_cms_page_form(slug: str, payload: CmsPageSubmission, db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(CmsPage).where(CmsPage.slug == slug, CmsPage.is_published == True))
    page = res.scalars().first()
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")
    subs = list(page.submissions or [])
    subs.append({**payload.model_dump(), "submitted_at": datetime.now(timezone.utc).isoformat()})
    page.submissions = subs
    await db.commit()
    return {"message": "Submission received"}


@router.get("/posts")
async def list_cms_posts(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(CMS_PERM),
):
    res = await db.execute(select(CmsPost).order_by(CmsPost.created_at.desc()))
    return res.scalars().all()


@router.get("/posts/public/{slug}")
async def get_public_cms_post(slug: str, db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(CmsPost).where(CmsPost.slug == slug, CmsPost.is_published == True))
    post = res.scalars().first()
    if not post:
        raise HTTPException(status_code=404, detail="Article not found")
    return {
        "id": str(post.id),
        "title": post.title,
        "slug": post.slug,
        "summary": post.summary,
        "content_html": sanitize_html(post.content_html),
        "cover_image_url": post.cover_image_url,
        "created_at": post.created_at.isoformat() if post.created_at else None,
    }


@router.post("/posts", status_code=status.HTTP_201_CREATED)
async def create_cms_post(
    payload: CmsPostCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(CMS_PERM),
):
    existing = await db.execute(select(CmsPost).where(CmsPost.slug == payload.slug))
    if existing.scalars().first():
        raise HTTPException(status_code=400, detail="Post slug already exists")
    data = payload.model_dump()
    data["content_html"] = sanitize_html(data.get("content_html"))
    if data.get("cover_image_url"):
        safe_cover = sanitize_safe_url(data["cover_image_url"], allow_relative=True)
        if not safe_cover:
            raise HTTPException(status_code=400, detail="Invalid cover_image_url.")
        data["cover_image_url"] = safe_cover
    post = CmsPost(**data)
    db.add(post)
    await db.flush()
    await log_audit(db, current_user, "CMS_POST_CREATED", "cms_post", post.id, {"title": post.title})
    await db.commit()
    await db.refresh(post)
    return post


@router.patch("/posts/{post_id}")
async def update_cms_post(
    post_id: UUID,
    payload: CmsPostUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(CMS_PERM),
):
    res = await db.execute(select(CmsPost).where(CmsPost.id == post_id))
    post = res.scalars().first()
    if not post:
        raise HTTPException(status_code=404, detail="Article not found")
    updates = payload.model_dump(exclude_unset=True)
    if "content_html" in updates and updates["content_html"] is not None:
        updates["content_html"] = sanitize_html(updates["content_html"])
    if "cover_image_url" in updates and updates["cover_image_url"]:
        safe_cover = sanitize_safe_url(updates["cover_image_url"], allow_relative=True)
        if not safe_cover:
            raise HTTPException(status_code=400, detail="Invalid cover_image_url.")
        updates["cover_image_url"] = safe_cover
    for field, value in updates.items():
        setattr(post, field, value)
    await log_audit(db, current_user, "CMS_POST_UPDATED", "cms_post", post.id, {"title": post.title})
    await db.commit()
    await db.refresh(post)
    return post


@router.delete("/posts/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_cms_post(
    post_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(CMS_PERM),
):
    res = await db.execute(select(CmsPost).where(CmsPost.id == post_id))
    post = res.scalars().first()
    if not post:
        raise HTTPException(status_code=404, detail="Article not found")
    await log_audit(db, current_user, "CMS_POST_DELETED", "cms_post", post.id, {"title": post.title})
    await db.delete(post)
    await db.commit()
