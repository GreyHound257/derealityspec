from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.database import get_db
from core.security import get_current_user, get_password_hash, assert_can_manage_account
from core.audit import log_audit
from models.all import User, Role, StaffAttendance, Memo
from schemas.staff import (
    StaffCreate,
    StaffUpdate,
    StaffResponse,
    AttendanceCreate,
    AttendanceResponse,
    MemoCreate,
    MemoResponse,
)
from typing import List, Optional
from uuid import UUID
from datetime import datetime, timezone

router = APIRouter()


@router.get("/", response_model=List[StaffResponse])
async def list_staff(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(User).options(selectinload(User.role)).order_by(User.full_name.asc())
    )
    users = result.scalars().all()
    responses = []
    for u in users:
        data = StaffResponse.model_validate(u)
        data.role_name = u.role.name if u.role else None
        responses.append(data)
    return responses


@router.post("/", response_model=StaffResponse, status_code=status.HTTP_201_CREATED)
async def create_staff(
    staff: StaffCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    target_role = None
    if staff.role_id:
        role_res = await db.execute(select(Role).where(Role.id == staff.role_id))
        target_role = role_res.scalars().first()
        if not target_role:
            raise HTTPException(status_code=404, detail="Selected role not found")

    assert_can_manage_account(current_user, new_role=target_role)

    existing = await db.execute(select(User).where(User.email == staff.email))
    if existing.scalars().first():
        raise HTTPException(status_code=400, detail="Email already registered")

    new_user = User(
        full_name=staff.full_name,
        email=staff.email,
        hashed_password=get_password_hash(staff.password),
        phone=staff.phone,
        address=staff.address,
        department=staff.department,
        role_id=staff.role_id,
        referral_code=staff.referral_code,
        referred_by_id=staff.referred_by_id,
        identities=staff.identities or ["Staff"],
        dob=staff.dob,
        is_active=True,
    )
    db.add(new_user)
    await db.flush()
    await log_audit(db, current_user, "STAFF_CREATED", "user", new_user.id, {"full_name": new_user.full_name})
    await db.commit()

    result = await db.execute(
        select(User).options(selectinload(User.role)).where(User.id == new_user.id)
    )
    user = result.scalars().first()
    data = StaffResponse.model_validate(user)
    data.role_name = user.role.name if user.role else None
    return data


@router.get("/attendance", response_model=List[AttendanceResponse])
async def list_attendance(
    date: Optional[str] = Query(None, description="Filter by date (YYYY-MM-DD)"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = (
        select(StaffAttendance)
        .options(selectinload(StaffAttendance.user))
        .order_by(StaffAttendance.clock_in.desc())
    )
    if date:
        query = query.where(StaffAttendance.date == date)
    result = await db.execute(query)
    items = []
    for a in result.scalars().all():
        d = AttendanceResponse.model_validate(a)
        d.user_name = a.user.full_name if a.user else None
        items.append(d)
    return items


@router.post("/attendance/clock-in", response_model=AttendanceResponse, status_code=status.HTTP_201_CREATED)
async def clock_in(
    attendance: AttendanceCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    now = datetime.now(timezone.utc)
    record = StaffAttendance(
        user_id=attendance.user_id,
        clock_in=now,
        date=now.strftime("%Y-%m-%d"),
        notes=attendance.notes,
    )
    db.add(record)
    await db.commit()
    res = await db.execute(
        select(StaffAttendance).options(selectinload(StaffAttendance.user)).where(StaffAttendance.id == record.id)
    )
    a = res.scalars().first()
    d = AttendanceResponse.model_validate(a)
    d.user_name = a.user.full_name if a.user else None
    return d


@router.post("/attendance/clock-out/{attendance_id}", response_model=AttendanceResponse)
async def clock_out(
    attendance_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(StaffAttendance).options(selectinload(StaffAttendance.user)).where(StaffAttendance.id == attendance_id)
    )
    record = result.scalars().first()
    if not record:
        raise HTTPException(status_code=404, detail="Attendance record not found")
    if record.clock_out:
        raise HTTPException(status_code=400, detail="Already clocked out")

    record.clock_out = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(record)
    d = AttendanceResponse.model_validate(record)
    d.user_name = record.user.full_name if record.user else None
    return d


# ─── Memos ────────────────────────────────────────────────────────────────────

@router.get("/memos/list", response_model=List[MemoResponse])
async def list_memos(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    res = await db.execute(
        select(Memo)
        .options(selectinload(Memo.sender), selectinload(Memo.recipient))
        .order_by(Memo.created_at.desc())
    )
    items = []
    for m in res.scalars().all():
        items.append(
            MemoResponse(
                id=m.id,
                sender_id=m.sender_id,
                sender_name=m.sender.full_name if m.sender else None,
                recipient_id=m.recipient_id,
                recipient_name=m.recipient.full_name if m.recipient else "All Staff",
                subject=m.subject,
                body=m.body,
                is_read=m.is_read,
                created_at=m.created_at,
            )
        )
    return items


@router.post("/memos", response_model=MemoResponse, status_code=status.HTTP_201_CREATED)
async def send_memo(
    payload: MemoCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    memo = Memo(
        sender_id=current_user.id,
        recipient_id=payload.recipient_id,
        subject=payload.subject,
        body=payload.body,
    )
    db.add(memo)
    await db.flush()
    await log_audit(db, current_user, "MEMO_SENT", "memo", memo.id, {"subject": memo.subject})
    await db.commit()

    res = await db.execute(
        select(Memo).options(selectinload(Memo.sender), selectinload(Memo.recipient)).where(Memo.id == memo.id)
    )
    m = res.scalars().first()
    return MemoResponse(
        id=m.id,
        sender_id=m.sender_id,
        sender_name=m.sender.full_name if m.sender else None,
        recipient_id=m.recipient_id,
        recipient_name=m.recipient.full_name if m.recipient else "All Staff",
        subject=m.subject,
        body=m.body,
        is_read=m.is_read,
        created_at=m.created_at,
    )


@router.get("/{user_id}", response_model=StaffResponse)
async def get_staff_member(
    user_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(User).options(selectinload(User.role)).where(User.id == user_id)
    )
    user = result.scalars().first()
    if not user:
        raise HTTPException(status_code=404, detail="Staff member not found")
    data = StaffResponse.model_validate(user)
    data.role_name = user.role.name if user.role else None
    return data


@router.patch("/{user_id}", response_model=StaffResponse)
async def update_staff_member(
    user_id: UUID,
    update: StaffUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(User).options(selectinload(User.role)).where(User.id == user_id)
    )
    user = result.scalars().first()
    if not user:
        raise HTTPException(status_code=404, detail="Staff member not found")

    updates = update.model_dump(exclude_unset=True)
    new_role = None
    if updates.get("role_id"):
        role_res = await db.execute(select(Role).where(Role.id == updates["role_id"]))
        new_role = role_res.scalars().first()
        if not new_role:
            raise HTTPException(status_code=404, detail="Selected role not found")

    assert_can_manage_account(
        current_user,
        target_user=user,
        new_role=new_role,
        is_deactivate=(updates.get("is_active") is False),
    )

    for field, value in updates.items():
        setattr(user, field, value)

    await log_audit(db, current_user, "STAFF_UPDATED", "user", user.id, {"full_name": user.full_name})
    await db.commit()

    result = await db.execute(
        select(User).options(selectinload(User.role)).where(User.id == user_id)
    )
    user = result.scalars().first()
    data = StaffResponse.model_validate(user)
    data.role_name = user.role.name if user.role else None
    return data


@router.delete("/{user_id}", response_model=StaffResponse)
async def soft_delete_staff(
    user_id: UUID,
    permanent: bool = Query(False, description="Permanently delete if no linked financial/client records exist"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(User).options(selectinload(User.role)).where(User.id == user_id)
    )
    user = result.scalars().first()
    if not user:
        raise HTTPException(status_code=404, detail="Staff member not found")

    assert_can_manage_account(current_user, target_user=user, is_deactivate=True)

    if permanent:
        snapshot = StaffResponse.model_validate(user)
        snapshot.role_name = user.role.name if user.role else None
        snapshot.is_active = False
        try:
            await db.delete(user)
            await log_audit(db, current_user, "STAFF_DELETED", "user", user_id, {"full_name": snapshot.full_name})
            await db.commit()
            return snapshot
        except Exception:
            await db.rollback()
            raise HTTPException(
                status_code=409,
                detail="Account has linked sales, payments, or audit records and cannot be permanently deleted; deactivate it instead.",
            )

    user.is_active = False
    await log_audit(db, current_user, "STAFF_DEACTIVATED", "user", user.id, {"full_name": user.full_name})
    await db.commit()
    result = await db.execute(
        select(User).options(selectinload(User.role)).where(User.id == user_id)
    )
    user = result.scalars().first()
    data = StaffResponse.model_validate(user)
    data.role_name = user.role.name if user.role else None
    return data
