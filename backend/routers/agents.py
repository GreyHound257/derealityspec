from typing import List
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from core.audit import log_audit
from core.database import get_db
from core.security import get_current_user, has_permission, require_permission
from models.all import AgentPay, Client, User
from schemas.agents import AgentResponse, CommissionResponse

router = APIRouter()

FINANCE_OR_LEADERSHIP_PERMS = (
    "can_settle_commissions",
    "approve_payments",
    "payment_authorization",
    "accountant",
    "admin_manager",
    "director",
)


@router.get("/leaderboard", response_model=List[AgentResponse])
async def agent_leaderboard(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    can_view_all = has_permission(current_user, *FINANCE_OR_LEADERSHIP_PERMS)
    result = await db.execute(
        select(User).where(User.referral_code.isnot(None)).order_by(User.full_name.asc())
    )
    agents = result.scalars().all()
    responses = []
    for agent in agents:
        commission_count = (
            await db.execute(select(func.count(AgentPay.id)).where(AgentPay.agent_id == agent.id))
        ).scalar() or 0
        total_earned = (
            float(
                (await db.execute(select(func.sum(AgentPay.payout_amount)).where(AgentPay.agent_id == agent.id))).scalar()
                or 0
            )
            if (can_view_all or agent.id == current_user.id)
            else 0.0
        )
        responses.append(
            AgentResponse(
                id=agent.id,
                full_name=agent.full_name,
                email=agent.email if (can_view_all or agent.id == current_user.id) else "",
                referral_code=agent.referral_code,
                department=agent.department,
                created_at=agent.created_at,
                commission_count=commission_count,
                total_earned=total_earned,
            )
        )
    responses.sort(key=lambda x: x.commission_count, reverse=True)
    return responses


@router.get("/tree")
async def get_agent_tree(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Build multi-tier agent hierarchy; non-finance users only see payout amounts for themselves/downline."""
    can_view_all = has_permission(current_user, *FINANCE_OR_LEADERSHIP_PERMS, "human_resources")

    users_res = await db.execute(
        select(User).options(selectinload(User.role)).order_by(User.created_at.asc())
    )
    all_users = users_res.scalars().all()

    clients_res = await db.execute(select(Client))
    all_clients = clients_res.scalars().all()

    pay_res = await db.execute(select(AgentPay))
    all_pays = pay_res.scalars().all()

    nodes = {}
    for u in all_users:
        if not u.referral_code and not (u.identities and "Agent" in u.identities):
            continue
        is_self = u.id == current_user.id
        is_direct_downline = u.referred_by_id == current_user.id
        show_financials = can_view_all or is_self or is_direct_downline
        user_clients = [c for c in all_clients if c.referred_by_id == u.id]
        user_pays = [p for p in all_pays if p.agent_id == u.id]
        nodes[str(u.id)] = {
            "id": str(u.id),
            "name": u.full_name,
            "email": u.email if show_financials else None,
            "role": u.role.name if u.role else (u.department or "Agent"),
            "referral_code": u.referral_code,
            "referred_by_id": str(u.referred_by_id) if u.referred_by_id else None,
            "referrals": len(user_clients),
            "total_earned": sum(p.payout_amount for p in user_pays) if show_financials else 0.0,
            "unpaid_earned": sum(p.payout_amount for p in user_pays if p.status == "unpaid") if show_financials else 0.0,
            "settled_earned": sum(p.payout_amount for p in user_pays if p.status == "settled") if show_financials else 0.0,
            "children": [],
        }

    roots = []
    for uid, node in nodes.items():
        parent_id = node["referred_by_id"]
        if parent_id and parent_id in nodes and parent_id != uid:
            nodes[parent_id]["children"].append(node)
        else:
            roots.append(node)

    return roots


@router.get("/commissions", response_model=List[CommissionResponse])
async def list_all_commissions(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = select(AgentPay).options(selectinload(AgentPay.agent)).order_by(AgentPay.created_at.desc())
    if not has_permission(current_user, *FINANCE_OR_LEADERSHIP_PERMS):
        stmt = stmt.where(AgentPay.agent_id == current_user.id)
    result = await db.execute(stmt)
    commissions = result.scalars().all()
    return [
        CommissionResponse(
            id=c.id,
            agent_id=c.agent_id,
            payment_id=c.payment_id,
            commission_percentage=c.commission_percentage,
            payout_amount=c.payout_amount,
            status=c.status,
            created_at=c.created_at,
            agent_name=c.agent.full_name if c.agent else None,
        )
        for c in commissions
    ]


@router.get("/", response_model=List[AgentResponse])
async def list_agents(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await agent_leaderboard(db=db, current_user=current_user)


@router.get("/{agent_id}/commission", response_model=List[CommissionResponse])
async def get_agent_commission(
    agent_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if agent_id != current_user.id and not has_permission(current_user, *FINANCE_OR_LEADERSHIP_PERMS):
        raise HTTPException(status_code=403, detail="You may only view your own commission ledger.")

    agent_result = await db.execute(select(User).where(User.id == agent_id))
    if not agent_result.scalars().first():
        raise HTTPException(status_code=404, detail="Agent not found")

    result = await db.execute(
        select(AgentPay)
        .options(selectinload(AgentPay.agent))
        .where(AgentPay.agent_id == agent_id)
        .order_by(AgentPay.created_at.desc())
    )
    return [
        CommissionResponse(
            id=c.id,
            agent_id=c.agent_id,
            payment_id=c.payment_id,
            commission_percentage=c.commission_percentage,
            payout_amount=c.payout_amount,
            status=c.status,
            created_at=c.created_at,
            agent_name=c.agent.full_name if c.agent else None,
        )
        for c in result.scalars().all()
    ]


@router.patch("/commissions/{commission_id}/settle", response_model=CommissionResponse)
async def settle_commission(
    commission_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission("can_settle_commissions", "approve_payments", "admin_manager", "director")),
):
    result = await db.execute(
        select(AgentPay).options(selectinload(AgentPay.agent)).where(AgentPay.id == commission_id).with_for_update()
    )
    commission = result.scalars().first()
    if not commission:
        raise HTTPException(status_code=404, detail="Commission record not found")
    if commission.status == "settled":
        raise HTTPException(status_code=400, detail="Commission is already settled")

    commission.status = "settled"
    await log_audit(
        db,
        current_user,
        "COMMISSION_SETTLED",
        "agent_pay",
        commission.id,
        {"agent_name": commission.agent.full_name if commission.agent else None, "amount": commission.payout_amount},
    )
    await db.commit()
    await db.refresh(commission)

    return CommissionResponse(
        id=commission.id,
        agent_id=commission.agent_id,
        payment_id=commission.payment_id,
        commission_percentage=commission.commission_percentage,
        payout_amount=commission.payout_amount,
        status=commission.status,
        created_at=commission.created_at,
        agent_name=commission.agent.full_name if commission.agent else None,
    )
