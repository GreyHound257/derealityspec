from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.database import get_db
from core.security import (
    assert_can_manage_account,
    get_current_user,
    get_password_hash,
    has_permission,
    require_permission,
    revoke_all_user_sessions,
)
from core.audit import log_audit
from models.all import User, Role, StaffAttendance, Memo, StaffRoutine, LeaveRequest
from schemas.staff import (
    StaffCreate,
    StaffUpdate,
    StaffResponse,
    AttendanceCreate,
    AttendanceResponse,
    MemoCreate,
    MemoResponse,
    RoutineCreate,
    RoutineResponse,
    LeaveCreate,
    LeaveReview,
    LeaveResponse,
)
from typing import List, Optional
from uuid import UUID
from datetime import datetime, timezone

router = APIRouter()

HR_VIEW_PERMS = ("admin_manager", "director", "human_resources", "head_of_department", "can_manage_accounts")


def _serialize_staff(u: User, actor: User) -> StaffResponse:
    can_view_sensitive = u.id == actor.id or has_permission(actor, *HR_VIEW_PERMS)
    data = StaffResponse.model_validate(u)
    data.role_name = u.role.name if u.role else None
    if not can_view_sensitive:
        data.salary_monthly = None
        data.address = None
        data.dob = None
        data.identities = None
    return data


@router.get("/", response_model=List[StaffResponse])
async def list_staff(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(User).options(selectinload(User.role)).order_by(User.full_name.asc())
    )
    users = result.scalars().all()
    return [_serialize_staff(u, current_user) for u in users]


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

    email_norm = str(staff.email).strip().lower()
    existing = await db.execute(select(User).where(func.lower(User.email) == email_norm))
    if existing.scalars().first():
        raise HTTPException(status_code=400, detail="Email already registered")

    clean_ref = (staff.referral_code or "").strip().upper() or None
    if clean_ref:
        ref_dup = (await db.execute(select(User.id).where(func.upper(User.referral_code) == clean_ref))).scalar()
        if ref_dup:
            raise HTTPException(status_code=400, detail=f"Referral code '{clean_ref}' is already assigned to another staff member.")

    new_user = User(
        full_name=staff.full_name.strip(),
        email=email_norm,
        hashed_password=get_password_hash(staff.password),
        phone=staff.phone,
        address=staff.address,
        department=staff.department,
        role_id=staff.role_id,
        referral_code=clean_ref,
        referred_by_id=staff.referred_by_id,
        identities=staff.identities or ["Staff"],
        dob=staff.dob,
        salary_monthly=staff.salary_monthly,
        employment_type=staff.employment_type or "Full-Time",
        is_active=True,
    )
    db.add(new_user)
    await db.flush()
    await log_audit(db, current_user, "STAFF_CREATED", "user", new_user.id, {"full_name": new_user.full_name})
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Email or referral code already exists.") from exc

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
    if not has_permission(current_user, *HR_VIEW_PERMS):
        query = query.where(StaffAttendance.user_id == current_user.id)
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
    target_uid = current_user.id
    if attendance.user_id != current_user.id:
        if not has_permission(current_user, *HR_VIEW_PERMS):
            raise HTTPException(status_code=403, detail="You may only clock in for yourself.")
        target_uid = attendance.user_id

    now = datetime.now(timezone.utc)
    record = StaffAttendance(
        user_id=target_uid,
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
    if record.user_id != current_user.id and not has_permission(current_user, *HR_VIEW_PERMS):
        raise HTTPException(status_code=403, detail="You may only clock out your own attendance session.")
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
    stmt = (
        select(Memo)
        .options(selectinload(Memo.sender), selectinload(Memo.recipient))
        .order_by(Memo.created_at.desc())
    )
    if not has_permission(current_user, "admin_manager", "director", "human_resources"):
        stmt = stmt.where(
            (Memo.recipient_id.is_(None))
            | (Memo.recipient_id == current_user.id)
            | (Memo.sender_id == current_user.id)
        )
    res = await db.execute(stmt)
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


# ─── Daily Routines & Leave Manager (HR Operations) ──────────────────────────

@router.get("/routines/list", response_model=List[RoutineResponse])
async def list_routines(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = (
        select(StaffRoutine)
        .options(selectinload(StaffRoutine.user))
        .order_by(StaffRoutine.routine_date.desc(), StaffRoutine.created_at.desc())
    )
    if not has_permission(current_user, *HR_VIEW_PERMS):
        stmt = stmt.where(StaffRoutine.user_id == current_user.id)
    res = await db.execute(stmt)
    items = []
    for r in res.scalars().all():
        d = RoutineResponse.model_validate(r)
        d.user_name = r.user.full_name if r.user else None
        items.append(d)
    return items


@router.post("/routines", response_model=RoutineResponse, status_code=status.HTTP_201_CREATED)
async def create_routine(
    payload: RoutineCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    routine = StaffRoutine(
        user_id=current_user.id,
        routine_date=payload.routine_date,
        summary=payload.summary,
        hours_worked=payload.hours_worked,
    )
    db.add(routine)
    await db.flush()
    await log_audit(db, current_user, "ROUTINE_LOGGED", "routine", routine.id, {"date": payload.routine_date})
    await db.commit()
    d = RoutineResponse.model_validate(routine)
    d.user_name = current_user.full_name
    return d


@router.get("/leave/list", response_model=List[LeaveResponse])
async def list_leave_requests(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = (
        select(LeaveRequest)
        .options(selectinload(LeaveRequest.user), selectinload(LeaveRequest.reviewed_by))
        .order_by(LeaveRequest.created_at.desc())
    )
    if not has_permission(current_user, *HR_VIEW_PERMS):
        stmt = stmt.where(LeaveRequest.user_id == current_user.id)
    res = await db.execute(stmt)
    items = []
    for lr in res.scalars().all():
        d = LeaveResponse.model_validate(lr)
        d.user_name = lr.user.full_name if lr.user else None
        d.reviewed_by_name = lr.reviewed_by.full_name if lr.reviewed_by else None
        items.append(d)
    return items


@router.post("/leave", response_model=LeaveResponse, status_code=status.HTTP_201_CREATED)
async def request_leave(
    payload: LeaveCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    lr = LeaveRequest(
        user_id=current_user.id,
        leave_type=payload.leave_type,
        start_date=payload.start_date,
        end_date=payload.end_date,
        reason=payload.reason,
        status="pending",
    )
    db.add(lr)
    await db.flush()
    await log_audit(db, current_user, "LEAVE_REQUESTED", "leave", lr.id, {"leave_type": payload.leave_type})
    await db.commit()
    d = LeaveResponse.model_validate(lr)
    d.user_name = current_user.full_name
    return d


@router.patch("/leave/{leave_id}/review", response_model=LeaveResponse)
async def review_leave_request(
    leave_id: UUID,
    payload: LeaveReview,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(
        require_permission("admin_manager", "director", "human_resources", "head_of_department")
    ),
):
    if payload.status not in ("approved", "rejected"):
        raise HTTPException(status_code=400, detail="Status must be 'approved' or 'rejected'")
    res = await db.execute(
        select(LeaveRequest)
        .options(selectinload(LeaveRequest.user))
        .where(LeaveRequest.id == leave_id)
    )
    lr = res.scalars().first()
    if not lr:
        raise HTTPException(status_code=404, detail="Leave request not found")
    lr.status = payload.status
    lr.reviewed_by_id = current_user.id
    await log_audit(db, current_user, f"LEAVE_{payload.status.upper()}", "leave", lr.id, {"staff": lr.user.full_name if lr.user else None})
    await db.commit()
    d = LeaveResponse.model_validate(lr)
    d.user_name = lr.user.full_name if lr.user else None
    d.reviewed_by_name = current_user.full_name
    return d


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
    return _serialize_staff(user, current_user)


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

    if "email" in updates and updates["email"] is not None:
        email_norm = str(updates["email"]).strip().lower()
        dup_email = (
            await db.execute(select(User.id).where(func.lower(User.email) == email_norm, User.id != user_id))
        ).scalar()
        if dup_email:
            raise HTTPException(status_code=400, detail="Another account already uses this email.")
        updates["email"] = email_norm

    if "referral_code" in updates:
        clean_ref = (updates["referral_code"] or "").strip().upper() or None
        if clean_ref:
            dup_ref = (
                await db.execute(
                    select(User.id).where(func.upper(User.referral_code) == clean_ref, User.id != user_id)
                )
            ).scalar()
            if dup_ref:
                raise HTTPException(status_code=400, detail=f"Referral code '{clean_ref}' is already in use.")
        updates["referral_code"] = clean_ref

    for field, value in updates.items():
        setattr(user, field, value)

    if updates.get("is_active") is False:
        await revoke_all_user_sessions(db, user.id)

    await log_audit(db, current_user, "STAFF_UPDATED", "user", user.id, {"full_name": user.full_name})
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Email or referral code already exists.") from exc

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
            await revoke_all_user_sessions(db, user.id)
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
    await revoke_all_user_sessions(db, user.id)
    await log_audit(db, current_user, "STAFF_DEACTIVATED", "user", user.id, {"full_name": user.full_name})
    await db.commit()
    result = await db.execute(
        select(User).options(selectinload(User.role)).where(User.id == user_id)
    )
    user = result.scalars().first()
    data = StaffResponse.model_validate(user)
    data.role_name = user.role.name if user.role else None
    return data
