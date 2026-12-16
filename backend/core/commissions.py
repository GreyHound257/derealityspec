from typing import Any, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from models.all import AgentPay, Client, Estate, ExternalReferrer, Payment, User


def normalize_commission_tiers(raw_tiers: Any) -> list[dict[str, Any]]:
    """Validate and sort commission tiers into [{tier, label, pct}]. Empty list = 0 commission tiers."""
    if not isinstance(raw_tiers, list):
        return []
    cleaned: list[dict[str, Any]] = []
    seen_tiers: set[int] = set()
    for idx, item in enumerate(raw_tiers, start=1):
        if not isinstance(item, dict):
            continue
        tier_num = int(item.get("tier") or idx)
        if tier_num < 1 or tier_num in seen_tiers:
            continue
        pct = float(item.get("pct") if item.get("pct") is not None else 0.0)
        if pct < 0 or pct > 100:
            continue
        label = str(item.get("label") or (f"Tier {tier_num}" if tier_num > 1 else "Realtor")).strip()[:64]
        seen_tiers.add(tier_num)
        cleaned.append({"tier": tier_num, "label": label, "pct": round(pct, 4)})
    cleaned.sort(key=lambda x: x["tier"])
    return cleaned


def resolve_estate_commission_tiers(
    estate: Optional[Estate],
    brand_settings: Optional[dict[str, Any]] = None,
) -> list[dict[str, Any]]:
    """Use per-estate commission_tiers_json if explicitly set (including [] for none); else company default."""
    if estate is not None and estate.commission_tiers_json is not None:
        return normalize_commission_tiers(estate.commission_tiers_json)
    if brand_settings and brand_settings.get("default_commission_tiers_json") is not None:
        return normalize_commission_tiers(brand_settings["default_commission_tiers_json"])
    return [{"tier": 1, "label": "Realtor", "pct": 10.0}]


async def create_commissions_for_payment(
    db: AsyncSession,
    payment: Payment,
    client: Optional[Client],
    estate: Optional[Estate] = None,
    brand_settings: Optional[dict[str, Any]] = None,
    override_tier1_pct: Optional[float] = None,
    explicit_recipients: Optional[list[dict[str, Any]]] = None,
) -> list[AgentPay]:
    """
    Create idempotent multi-tier AgentPay rows for a payment.
    Walks Staff/ExternalReferrer uplines by tier unless explicit_recipients is provided (e.g. from spreadsheet import).
    """
    if payment.amount <= 0:
        return []

    existing_tiers_res = await db.execute(
        select(AgentPay.tier).where(AgentPay.payment_id == payment.id)
    )
    existing_tiers = {row[0] for row in existing_tiers_res.all()}
    created: list[AgentPay] = []

    if explicit_recipients:
        for item in explicit_recipients:
            tier_num = int(item.get("tier") or 1)
            if tier_num in existing_tiers:
                continue
            pct = float(item.get("pct") or 0.0)
            if pct <= 0:
                continue
            uid = item.get("agent_id")
            ext_id = item.get("external_referrer_id")
            if not uid and not ext_id:
                continue
            row = AgentPay(
                agent_id=uid,
                external_referrer_id=ext_id,
                payment_id=payment.id,
                tier=tier_num,
                tier_label=item.get("label") or (f"Upline {tier_num - 1}" if tier_num > 1 else "Realtor"),
                recipient_name=item.get("name"),
                commission_percentage=round(pct, 4),
                payout_amount=round(payment.amount * (pct / 100.0), 2),
                status="unpaid",
            )
            db.add(row)
            created.append(row)
            existing_tiers.add(tier_num)
        return created

    if not client:
        return []

    tiers = resolve_estate_commission_tiers(estate, brand_settings)
    if not tiers:
        return []

    if override_tier1_pct is not None and tiers and tiers[0]["tier"] == 1:
        tiers = [{"tier": 1, "label": tiers[0]["label"], "pct": float(override_tier1_pct)}, *tiers[1:]]

    # Build upline chain: Tier 1 can be Staff User or ExternalReferrer; Tier 2+ walk User.referred_by_id
    chain: list[tuple[Optional[User], Optional[ExternalReferrer]]] = []
    if client.referred_by_id:
        u = (await db.execute(select(User).where(User.id == client.referred_by_id))).scalars().first()
        if u:
            chain.append((u, None))
            cur = u
            visited = {u.id}
            while len(chain) < len(tiers) and cur.referred_by_id and cur.referred_by_id not in visited:
                visited.add(cur.referred_by_id)
                nxt = (await db.execute(select(User).where(User.id == cur.referred_by_id))).scalars().first()
                if not nxt:
                    break
                chain.append((nxt, None))
                cur = nxt
    elif client.external_referrer_id:
        ext = (
            await db.execute(select(ExternalReferrer).where(ExternalReferrer.id == client.external_referrer_id))
        ).scalars().first()
        if ext:
            chain.append((None, ext))

    for idx, tier_cfg in enumerate(tiers):
        tier_num = int(tier_cfg["tier"])
        pct = float(tier_cfg.get("pct") or 0.0)
        if pct <= 0 or tier_num in existing_tiers:
            continue
        if idx >= len(chain):
            break
        u, ext = chain[idx]
        name = u.full_name if u else (ext.full_name if ext else None)
        row = AgentPay(
            agent_id=u.id if u else None,
            external_referrer_id=ext.id if ext else None,
            payment_id=payment.id,
            tier=tier_num,
            tier_label=tier_cfg.get("label") or f"Tier {tier_num}",
            recipient_name=name,
            commission_percentage=pct,
            payout_amount=round(payment.amount * (pct / 100.0), 2),
            status="unpaid",
        )
        db.add(row)
        created.append(row)
        existing_tiers.add(tier_num)

    return created
