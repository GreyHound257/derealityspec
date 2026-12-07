from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.database import get_db
from core.security import get_current_user
from core.audit import log_audit
from models.all import Task, User
from schemas.tasks import TaskCreate, TaskUpdate, TaskResponse
from typing import List, Optional
from uuid import UUID

router = APIRouter()


@router.get("/", response_model=List[TaskResponse])
async def list_tasks(
    assigned_to: Optional[UUID] = Query(None),
    task_status: Optional[str] = Query(None, alias="status"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List tasks with optional filters by assigned_to and status."""
    query = (
        select(Task)
        .options(
            selectinload(Task.assigned_to),
            selectinload(Task.assigned_by),
        )
        .order_by(Task.created_at.desc())
    )
    if assigned_to:
        query = query.where(Task.assigned_to_id == assigned_to)
    if task_status:
        query = query.where(Task.status == task_status)

    result = await db.execute(query)
    tasks = result.scalars().all()

    responses = []
    for t in tasks:
        data = TaskResponse.model_validate(t)
        data.assigned_to_name = t.assigned_to.full_name if t.assigned_to else None
        responses.append(data)
    return responses


@router.post("/", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
async def create_task(
    task: TaskCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a new task."""
    new_task = Task(**task.model_dump())
    if not new_task.assigned_by_id:
        new_task.assigned_by_id = current_user.id
    db.add(new_task)
    await db.flush()
    await log_audit(db, current_user, "TASK_CREATED", "task", new_task.id, {"title": new_task.title})
    await db.commit()
    await db.refresh(new_task)

    # Reload with relationships
    result = await db.execute(
        select(Task)
        .options(selectinload(Task.assigned_to), selectinload(Task.assigned_by))
        .where(Task.id == new_task.id)
    )
    task_obj = result.scalars().first()
    data = TaskResponse.model_validate(task_obj)
    data.assigned_to_name = task_obj.assigned_to.full_name if task_obj.assigned_to else None
    return data


@router.get("/{task_id}", response_model=TaskResponse)
async def get_task(
    task_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get a single task by ID."""
    result = await db.execute(
        select(Task)
        .options(selectinload(Task.assigned_to), selectinload(Task.assigned_by))
        .where(Task.id == task_id)
    )
    task_obj = result.scalars().first()
    if not task_obj:
        raise HTTPException(status_code=404, detail="Task not found")
    data = TaskResponse.model_validate(task_obj)
    data.assigned_to_name = task_obj.assigned_to.full_name if task_obj.assigned_to else None
    return data


@router.patch("/{task_id}", response_model=TaskResponse)
async def update_task(
    task_id: UUID,
    update: TaskUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update a task (partial update)."""
    result = await db.execute(
        select(Task)
        .options(selectinload(Task.assigned_to), selectinload(Task.assigned_by))
        .where(Task.id == task_id)
    )
    task_obj = result.scalars().first()
    if not task_obj:
        raise HTTPException(status_code=404, detail="Task not found")

    update_data = update.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(task_obj, field, value)

    await db.commit()
    await db.refresh(task_obj)

    result = await db.execute(
        select(Task)
        .options(selectinload(Task.assigned_to), selectinload(Task.assigned_by))
        .where(Task.id == task_id)
    )
    task_obj = result.scalars().first()
    data = TaskResponse.model_validate(task_obj)
    data.assigned_to_name = task_obj.assigned_to.full_name if task_obj.assigned_to else None
    return data


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(
    task_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete a task."""
    result = await db.execute(select(Task).where(Task.id == task_id))
    task_obj = result.scalars().first()
    if not task_obj:
        raise HTTPException(status_code=404, detail="Task not found")

    await db.delete(task_obj)
    await db.commit()
