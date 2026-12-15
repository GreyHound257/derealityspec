from typing import Optional
from sqlalchemy import func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from models.all import User, ExternalReferrer


async def resolve_referral_code(
    db: AsyncSession,
    raw_code: Optional[str],
) -> tuple[Optional[User], Optional[ExternalReferrer]]:
    """Resolve an active referral code (case-insensitive, with prefix tolerance) against internal staff and external referrers."""
    if not raw_code:
        return None, None

    cleaned = raw_code.strip()
    if not cleaned:
        return None, None

    upper = cleaned.upper()
    candidates = [upper]
    if "-" not in upper:
        candidates.extend([f"DRS-REF-{upper}", f"RF3-{upper}"])
    elif upper.startswith("DRS-REF-"):
        candidates.append(upper.replace("DRS-REF-", "", 1))
    elif upper.startswith("RF3-"):
        candidates.append(upper.replace("RF3-", "", 1))

    # Check internal staff/agents first
    user_res = await db.execute(
        select(User).where(
            func.upper(User.referral_code).in_(candidates),
            User.is_active.is_(True),
        )
    )
    staff_user = user_res.scalars().first()
    if staff_user:
        return staff_user, None

    # Then check external referrers
    ext_res = await db.execute(
        select(ExternalReferrer).where(
            func.upper(ExternalReferrer.referral_code).in_(candidates),
            ExternalReferrer.is_active.is_(True),
        )
    )
    ext_ref = ext_res.scalars().first()
    if ext_ref:
        return None, ext_ref

    return None, None
