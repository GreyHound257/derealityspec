import httpx
from core.config import NODEMAILER_API_URL, NODEMAILER_API_KEY


async def dispatch_nodemailer(
    recipient: str,
    subject: str,
    html: str,
    target_url: str | None = None,
) -> tuple[str, str]:
    """Send a single email via configured Nodemailer API endpoint and return (status, detail)."""
    url = (target_url or NODEMAILER_API_URL or "").strip()
    if not url:
        return "queued", "NODEMAILER_API_URL not configured — saved to outbox log"

    is_local = "127.0.0.1" in url or "localhost" in url
    try:
        headers = {"Content-Type": "application/json"}
        if NODEMAILER_API_KEY:
            headers["Authorization"] = f"Bearer {NODEMAILER_API_KEY}"
        async with httpx.AsyncClient(timeout=12.0, trust_env=not is_local) as client:
            resp = await client.post(
                url,
                json={"to": recipient, "subject": subject, "html": html},
                headers=headers,
            )
            if resp.status_code < 300:
                return "sent", f"HTTP {resp.status_code}"
            return "failed", f"HTTP {resp.status_code}: {resp.text[:200]}"
    except Exception as exc:
        return "failed", str(exc)[:200]
