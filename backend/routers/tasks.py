from typing import List, Optional
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.audit import log_audit
from core.database import get_db
from core.security import get_current_user, has_permission
from models.all import Task, User
from schemas.tasks import TaskCreate, TaskResponse, TaskUpdate

router = APIRouter()

TASK_MANAGER_PERMS = ("assign_task", "head_of_department", "human_resources", "admin_manager", "director")


def _can_access_task(user: User, task_obj: Task) -> bool:
    if has_permission(user, *TASK_MANAGER_PERMS):
        return True
    return task_obj.assigned_to_id == user.id or task_obj.assigned_by_id == user.id


@router.get("/", response_model=List[TaskResponse])
async def list_tasks(
    assigned_to: Optional[UUID] = Query(None),
    task_status: Optional[str] = Query(None, alias="status"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List tasks: managers see all, staff see tasks assigned to or created by them."""
    query = (
        select(Task)
        .options(
            selectinload(Task.assigned_to),
            selectinload(Task.assigned_by),
        )
        .order_by(Task.created_at.desc())
    )
    if not has_permission(current_user, *TASK_MANAGER_PERMS):
        query = query.where(
            (Task.assigned_to_id == current_user.id) | (Task.assigned_by_id == current_user.id)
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
    """Create a task; assigning to another staff member requires task-assignment permission."""
    is_manager = has_permission(current_user, *TASK_MANAGER_PERMS)
    if task.assigned_to_id and task.assigned_to_id != current_user.id and not is_manager:
        raise HTTPException(
            status_code=403,
            detail="Only supervisors or task managers can assign tasks to other staff members.",
        )

    payload = task.model_dump()
    # Never trust client-supplied assigned_by_id unless manager overrides
    payload["assigned_by_id"] = current_user.id
    if not payload.get("assigned_to_id"):
        payload["assigned_to_id"] = current_user.id

    new_task = Task(**payload)
    db.add(new_task)
    await db.flush()
    await log_audit(db, current_user, "TASK_CREATED", "task", new_task.id, {"title": new_task.title})
    await db.commit()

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
    result = await db.execute(
        select(Task)
        .options(selectinload(Task.assigned_to), selectinload(Task.assigned_by))
        .where(Task.id == task_id)
    )
    task_obj = result.scalars().first()
    if not task_obj:
        raise HTTPException(status_code=404, detail="Task not found")
    if not _can_access_task(current_user, task_obj):
        raise HTTPException(status_code=403, detail="Access denied.")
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
    result = await db.execute(
        select(Task)
        .options(selectinload(Task.assigned_to), selectinload(Task.assigned_by))
        .where(Task.id == task_id)
    )
    task_obj = result.scalars().first()
    if not task_obj:
        raise HTTPException(status_code=404, detail="Task not found")
    if not _can_access_task(current_user, task_obj):
        raise HTTPException(status_code=403, detail="Access denied.")

    update_data = update.model_dump(exclude_unset=True)
    is_manager = has_permission(current_user, *TASK_MANAGER_PERMS)
    if not is_manager and task_obj.assigned_by_id != current_user.id:
        # Assignees can update their task status, not reassign or tamper with creator/instructions
        update_data = {k: v for k, v in update_data.items() if k in {"status"}}

    update_data.pop("assigned_by_id", None)
    for field, value in update_data.items():
        setattr(task_obj, field, value)

    await log_audit(db, current_user, "TASK_UPDATED", "task", task_obj.id, {"status": task_obj.status})
    await db.commit()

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
    result = await db.execute(select(Task).where(Task.id == task_id))
    task_obj = result.scalars().first()
    if not task_obj:
        raise HTTPException(status_code=404, detail="Task not found")
    if task_obj.assigned_by_id != current_user.id and not has_permission(current_user, *TASK_MANAGER_PERMS):
        raise HTTPException(status_code=403, detail="Only the task creator or a manager may delete this task.")

    await log_audit(db, current_user, "TASK_DELETED", "task", task_obj.id, {"title": task_obj.title})
    await db.delete(task_obj)
    await db.commit()
