import html
from datetime import date as date_type
from typing import List
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.audit import log_audit
from core.branding import get_brand_settings, render_letter_with_stationery
from core.database import get_db
from core.sanitize import sanitize_html
from core.security import require_permission
from models.all import LetterTemplate, User
from schemas.letters import (
    LetterGenerateRequest,
    LetterTemplateCreate,
    LetterTemplateResponse,
    LetterTemplateUpdate,
)

router = APIRouter()

LETTER_READ_PERMS = (
    "can_manage_letters",
    "can_manage_crm",
    "human_resources",
    "approve_payments",
    "admin_manager",
    "director",
    "marketer",
)
LETTER_WRITE_PERMS = (
    "can_manage_letters",
    "can_manage_crm",
    "human_resources",
    "admin_manager",
    "director",
)


@router.get("/templates", response_model=List[LetterTemplateResponse])
async def list_templates(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(*LETTER_READ_PERMS)),
):
    """List all letter templates."""
    result = await db.execute(
        select(LetterTemplate)
        .options(selectinload(LetterTemplate.created_by))
        .order_by(LetterTemplate.created_at.desc())
    )
    templates = result.scalars().all()

    responses = []
    for t in templates:
        data = LetterTemplateResponse.model_validate(t)
        data.created_by_name = t.created_by.full_name if t.created_by else None
        responses.append(data)
    return responses


@router.post("/templates", response_model=LetterTemplateResponse, status_code=status.HTTP_201_CREATED)
async def create_template(
    template: LetterTemplateCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(*LETTER_WRITE_PERMS)),
):
    """Create a sanitized letter template."""
    payload = template.model_dump()
    payload["body_html"] = sanitize_html(payload.get("body_html"))
    new_template = LetterTemplate(
        **payload,
        created_by_id=current_user.id,
    )
    db.add(new_template)
    await db.flush()
    await log_audit(db, current_user, "LETTER_TEMPLATE_CREATED", "letter", new_template.id, {"name": new_template.name})
    await db.commit()

    result = await db.execute(
        select(LetterTemplate)
        .options(selectinload(LetterTemplate.created_by))
        .where(LetterTemplate.id == new_template.id)
    )
    t = result.scalars().first()
    data = LetterTemplateResponse.model_validate(t)
    data.created_by_name = t.created_by.full_name if t.created_by else None
    return data


@router.get("/templates/{template_id}", response_model=LetterTemplateResponse)
async def get_template(
    template_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(*LETTER_READ_PERMS)),
):
    """Get a single letter template."""
    result = await db.execute(
        select(LetterTemplate)
        .options(selectinload(LetterTemplate.created_by))
        .where(LetterTemplate.id == template_id)
    )
    t = result.scalars().first()
    if not t:
        raise HTTPException(status_code=404, detail="Template not found")
    data = LetterTemplateResponse.model_validate(t)
    data.created_by_name = t.created_by.full_name if t.created_by else None
    return data


@router.patch("/templates/{template_id}", response_model=LetterTemplateResponse)
async def update_template(
    template_id: UUID,
    update: LetterTemplateUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(*LETTER_WRITE_PERMS)),
):
    """Update a letter template with HTML sanitization."""
    result = await db.execute(
        select(LetterTemplate)
        .options(selectinload(LetterTemplate.created_by))
        .where(LetterTemplate.id == template_id)
    )
    t = result.scalars().first()
    if not t:
        raise HTTPException(status_code=404, detail="Template not found")

    update_data = update.model_dump(exclude_unset=True)
    if "body_html" in update_data and update_data["body_html"] is not None:
        update_data["body_html"] = sanitize_html(update_data["body_html"])
    for field, value in update_data.items():
        setattr(t, field, value)

    await log_audit(db, current_user, "LETTER_TEMPLATE_UPDATED", "letter", t.id, {"name": t.name})
    await db.commit()

    result = await db.execute(
        select(LetterTemplate)
        .options(selectinload(LetterTemplate.created_by))
        .where(LetterTemplate.id == template_id)
    )
    t = result.scalars().first()
    data = LetterTemplateResponse.model_validate(t)
    data.created_by_name = t.created_by.full_name if t.created_by else None
    return data


@router.delete("/templates/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_template(
    template_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(*LETTER_WRITE_PERMS)),
):
    """Delete a letter template."""
    result = await db.execute(select(LetterTemplate).where(LetterTemplate.id == template_id))
    t = result.scalars().first()
    if not t:
        raise HTTPException(status_code=404, detail="Template not found")
    await log_audit(db, current_user, "LETTER_TEMPLATE_DELETED", "letter", t.id, {"name": t.name})
    await db.delete(t)
    await db.commit()


@router.post("/templates/{template_id}/generate")
async def generate_letter(
    template_id: UUID,
    request: LetterGenerateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(*LETTER_READ_PERMS)),
):
    """Render a legal letter with HTML-escaped variable interpolation, sanitization, and active letterhead stationery."""
    result = await db.execute(select(LetterTemplate).where(LetterTemplate.id == template_id))
    template = result.scalars().first()
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")

    brand = await get_brand_settings(db)
    curr = brand.get("currency_symbol") or "₦"
    date_str = request.date or date_type.today().strftime("%d %B %Y")
    amount_str = f"{curr}{request.amount:,.2f}" if request.amount is not None else ""

    rendered = sanitize_html(template.body_html)
    rendered = rendered.replace("{{client_name}}", html.escape(request.client_name))
    rendered = rendered.replace("{{plot_number}}", html.escape(request.plot_number))
    rendered = rendered.replace("{{estate_name}}", html.escape(request.estate_name))
    rendered = rendered.replace("{{reg_no}}", html.escape(request.reg_no or "—"))
    rendered = rendered.replace("{{company_name}}", html.escape(brand.get("company_name") or ""))
    rendered = rendered.replace("{{date}}", html.escape(date_str))
    rendered = rendered.replace("{{amount}}", html.escape(amount_str))
    safe_inner = sanitize_html(rendered)
    full_stationery = render_letter_with_stationery(
        brand,
        safe_inner,
        terms_text=template.terms_html,
        reg_no=request.reg_no,
        date_str=date_str,
    )

    return {
        "rendered_html": full_stationery,
        "template_name": template.name,
        "letterhead_url": brand.get("letterhead_url"),
        "letterhead_mode": brand.get("letterhead_mode"),
    }
