from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from sqlalchemy import func
from core.database import get_db
from core.security import get_current_user, require_permission
from core.audit import log_audit
from models.all import User, AgentPay, Client
from schemas.agents import AgentResponse, CommissionResponse
from typing import List
from uuid import UUID

router = APIRouter()


@router.get("/leaderboard", response_model=List[AgentResponse])
async def agent_leaderboard(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(User).where(User.referral_code.isnot(None)).order_by(User.full_name.asc())
    )
    agents = result.scalars().all()
    responses = []
    for agent in agents:
        commission_count = (
            await db.execute(select(func.count(AgentPay.id)).where(AgentPay.agent_id == agent.id))
        ).scalar() or 0
        total_earned = float(
            (await db.execute(select(func.sum(AgentPay.payout_amount)).where(AgentPay.agent_id == agent.id))).scalar()
            or 0
        )
        responses.append(
            AgentResponse(
                id=agent.id,
                full_name=agent.full_name,
                email=agent.email,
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
    """Build multi-tier agent hierarchy with client referrals and commissions."""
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
        user_clients = [c for c in all_clients if c.referred_by_id == u.id]
        user_pays = [p for p in all_pays if p.agent_id == u.id]
        nodes[str(u.id)] = {
            "id": str(u.id),
            "name": u.full_name,
            "email": u.email,
            "role": u.role.name if u.role else (u.department or "Agent"),
            "referral_code": u.referral_code,
            "referred_by_id": str(u.referred_by_id) if u.referred_by_id else None,
            "referrals": len(user_clients),
            "total_earned": sum(p.payout_amount for p in user_pays),
            "unpaid_earned": sum(p.payout_amount for p in user_pays if p.status == "unpaid"),
            "settled_earned": sum(p.payout_amount for p in user_pays if p.status == "settled"),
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
    result = await db.execute(
        select(AgentPay).options(selectinload(AgentPay.agent)).order_by(AgentPay.created_at.desc())
    )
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
        select(AgentPay).options(selectinload(AgentPay.agent)).where(AgentPay.id == commission_id)
    )
    commission = result.scalars().first()
    if not commission:
        raise HTTPException(status_code=404, detail="Commission record not found")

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
