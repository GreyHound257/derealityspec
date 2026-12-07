from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import HTMLResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.database import get_db
from core.security import get_current_user
from models.all import LetterTemplate, User
from schemas.letters import (
    LetterTemplateCreate,
    LetterTemplateUpdate,
    LetterTemplateResponse,
    LetterGenerateRequest,
)
from typing import List
from uuid import UUID
from datetime import date as date_type

router = APIRouter()


@router.get("/templates", response_model=List[LetterTemplateResponse])
async def list_templates(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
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
    current_user: User = Depends(get_current_user),
):
    """Create a new letter template."""
    new_template = LetterTemplate(
        **template.model_dump(),
        created_by_id=current_user.id,
    )
    db.add(new_template)
    await db.commit()
    await db.refresh(new_template)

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
    current_user: User = Depends(get_current_user),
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
    current_user: User = Depends(get_current_user),
):
    """Update a letter template (partial update)."""
    result = await db.execute(
        select(LetterTemplate)
        .options(selectinload(LetterTemplate.created_by))
        .where(LetterTemplate.id == template_id)
    )
    t = result.scalars().first()
    if not t:
        raise HTTPException(status_code=404, detail="Template not found")

    update_data = update.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(t, field, value)

    await db.commit()
    await db.refresh(t)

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
    current_user: User = Depends(get_current_user),
):
    """Delete a letter template."""
    result = await db.execute(select(LetterTemplate).where(LetterTemplate.id == template_id))
    t = result.scalars().first()
    if not t:
        raise HTTPException(status_code=404, detail="Template not found")
    await db.delete(t)
    await db.commit()


@router.post("/templates/{template_id}/generate")
async def generate_letter(
    template_id: UUID,
    request: LetterGenerateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Generate a rendered letter by substituting {{variables}} in the template body.
    Variables supported: {{client_name}}, {{plot_number}}, {{estate_name}},
                         {{date}}, {{amount}}
    Returns rendered HTML.
    """
    result = await db.execute(select(LetterTemplate).where(LetterTemplate.id == template_id))
    template = result.scalars().first()
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")

    date_str = request.date or date_type.today().strftime("%d %B %Y")
    amount_str = f"₦{request.amount:,.2f}" if request.amount is not None else ""

    rendered = template.body_html
    rendered = rendered.replace("{{client_name}}", request.client_name)
    rendered = rendered.replace("{{plot_number}}", request.plot_number)
    rendered = rendered.replace("{{estate_name}}", request.estate_name)
    rendered = rendered.replace("{{date}}", date_str)
    rendered = rendered.replace("{{amount}}", amount_str)
    if template.terms_html:
        rendered += f'<div style="margin-top:24px;padding-top:16px;border-top:1px solid #e5e7eb;font-size:12px;color:#4b5563;"><strong>Terms & Conditions:</strong><br/>{template.terms_html.replace(chr(10), "<br/>")}</div>'

    return {"rendered_html": rendered, "template_name": template.name}
