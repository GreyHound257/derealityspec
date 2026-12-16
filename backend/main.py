import asyncio
import os
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import Depends, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from core.config import API_V1_STR, PROJECT_NAME, UPLOAD_DIR
from core.database import AsyncSessionLocal
from core.security import decode_access_token, require_permission
from core.seed import run_seed
from core.uploads import safe_resolve_under
from core.ws_hub import plot_ws_manager
from models.all import User, UserSession
from sqlalchemy.future import select
from routers import (
    auth,
    users,
    roles,
    estates,
    plots,
    stats,
    clients,
    staff,
    agents,
    tasks,
    payments,
    letters,
    audit,
    crm,
    cms,
    storage,
    referrals,
    events,
    short_links,
    imports,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        async with AsyncSessionLocal() as db:
            await asyncio.wait_for(run_seed(db), timeout=25.0)
    except Exception as exc:
        print(f"[STARTUP WARN] run_seed did not complete during boot: {exc}")
    yield


from starlette.routing import Match

app = FastAPI(title=PROJECT_NAME, description="Enterprise REMS & CMS API", lifespan=lifespan, redirect_slashes=False)


class NormalizeTrailingSlashMiddleware:
    """Resolve trailing-slash mismatches internally so FastAPI never emits 307 redirects
    that leak http://127.0.0.1:8000 URLs through the Next.js proxy and drop session cookies."""

    def __init__(self, asgi_app, fastapi_app: FastAPI):
        self.asgi_app = asgi_app
        self.fastapi_app = fastapi_app

    def _has_full_match(self, scope) -> bool:
        for route in self.fastapi_app.routes:
            match, _ = route.matches(scope)
            if match == Match.FULL:
                return True
        return False

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            path = scope.get("path", "")
            if path and not self._has_full_match(scope):
                alt_path = path.rstrip("/") if (path.endswith("/") and len(path) > 1) else (path + "/" if not path.endswith("/") else None)
                if alt_path:
                    alt_scope = {**scope, "path": alt_path}
                    if self._has_full_match(alt_scope):
                        scope["path"] = alt_path
                        scope["raw_path"] = alt_path.encode("utf-8")
        await self.asgi_app(scope, receive, send)


_default_origins = ["http://localhost:3000", "http://127.0.0.1:3000"]
_extra_origins = [
    o.strip().rstrip("/")
    for o in (os.getenv("ALLOWED_ORIGINS", "") + "," + os.getenv("FRONTEND_URL", "")).split(",")
    if o.strip()
]

class SecurityHeadersMiddleware:
    """Attach standard security headers and strict cache controls on sensitive API endpoints."""

    def __init__(self, asgi_app):
        self.asgi_app = asgi_app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.asgi_app(scope, receive, send)
            return

        path = scope.get("path", "")
        is_sensitive = any(
            path.startswith(f"{API_V1_STR}{prefix}")
            for prefix in ("/auth", "/payments", "/clients", "/staff", "/audit", "/users", "/agents")
        ) or path.startswith("/uploads/receipts")

        async def _send_with_headers(message):
            if message["type"] == "http.response.start":
                raw_headers = list(message.get("headers") or [])
                existing = {k.lower() for k, _ in raw_headers}
                defaults = [
                    (b"x-content-type-options", b"nosniff"),
                    (b"x-frame-options", b"DENY"),
                    (b"referrer-policy", b"strict-origin-when-cross-origin"),
                    (b"permissions-policy", b"camera=(), microphone=(), geolocation=()"),
                ]
                if is_sensitive and b"cache-control" not in existing:
                    defaults.append((b"cache-control", b"no-store"))
                for k, v in defaults:
                    if k not in existing:
                        raw_headers.append((k, v))
                message = {**message, "headers": raw_headers}
            await send(message)

        await self.asgi_app(scope, receive, _send_with_headers)


app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys([*_default_origins, *_extra_origins])),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-CSRF-Token", "X-Passive-Poll"],
)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(NormalizeTrailingSlashMiddleware, fastapi_app=app)


@app.get("/uploads/receipts/{filename:path}")
async def serve_legacy_receipt_authenticated(
    filename: str,
    current_user: User = Depends(
        require_permission("approve_payments", "payment_authorization", "can_manage_payments", "can_manage_events", "accountant", "admin_manager", "director")
    ),
):
    """Block public StaticFiles access to legacy receipts; require finance/events RBAC."""
    target: Path = safe_resolve_under(UPLOAD_DIR / "receipts", filename)
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="Receipt not found")
    ext = target.suffix.lower()
    mime_map = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".pdf": "application/pdf"}
    return Response(
        content=target.read_bytes(),
        media_type=mime_map.get(ext, "application/octet-stream"),
        headers={"Content-Disposition": f'inline; filename="{target.name}"', "Cache-Control": "no-store"},
    )


app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

app.include_router(auth.router, prefix=API_V1_STR + "/auth", tags=["auth"])
app.include_router(users.router, prefix=API_V1_STR + "/users", tags=["users"])
app.include_router(roles.router, prefix=API_V1_STR + "/roles", tags=["roles"])
app.include_router(estates.router, prefix=API_V1_STR + "/estates", tags=["estates"])
app.include_router(plots.router, prefix=API_V1_STR + "/plots", tags=["plots"])
app.include_router(stats.router, prefix=API_V1_STR + "/stats", tags=["stats"])
app.include_router(clients.router, prefix=API_V1_STR + "/clients", tags=["clients"])
app.include_router(staff.router, prefix=API_V1_STR + "/staff", tags=["staff"])
app.include_router(agents.router, prefix=API_V1_STR + "/agents", tags=["agents"])
app.include_router(tasks.router, prefix=API_V1_STR + "/tasks", tags=["tasks"])
app.include_router(payments.router, prefix=API_V1_STR + "/payments", tags=["payments"])
app.include_router(letters.router, prefix=API_V1_STR + "/letters", tags=["letters"])
app.include_router(audit.router, prefix=API_V1_STR + "/audit", tags=["audit"])
app.include_router(crm.router, prefix=API_V1_STR + "/crm", tags=["crm"])
app.include_router(cms.router, prefix=API_V1_STR + "/cms", tags=["cms"])
app.include_router(storage.router, prefix=API_V1_STR + "/storage", tags=["storage"])
app.include_router(referrals.router, prefix=API_V1_STR + "/referrals", tags=["referrals"])
app.include_router(events.router, prefix=API_V1_STR + "/events", tags=["events"])
app.include_router(short_links.router, prefix=API_V1_STR + "/short-links", tags=["short-links"])
app.include_router(imports.router, prefix=API_V1_STR + "/imports", tags=["imports"])


@app.websocket(API_V1_STR + "/ws/plots")
async def websocket_plots_updates(websocket: WebSocket):
    """Authenticated live WebSocket channel pushing plot inventory updates to portal map viewers."""
    token = websocket.cookies.get("access_token") or websocket.query_params.get("token")
    if not token:
        await websocket.close(code=4401)
        return
    if token.lower().startswith("bearer "):
        token = token[7:].strip()
    payload = decode_access_token(token)
    if not payload or not payload.get("sid"):
        await websocket.close(code=4401)
        return
    try:
        from uuid import UUID
        from datetime import datetime, timezone
        sid = UUID(str(payload["sid"]))
        async with AsyncSessionLocal() as db:
            sess = (await db.execute(select(UserSession).where(UserSession.id == sid))).scalars().first()
            now = datetime.now(timezone.utc)
            if not sess or sess.revoked_at is not None or sess.expires_at < now:
                await websocket.close(code=4401)
                return
    except Exception:
        await websocket.close(code=4401)
        return

    await plot_ws_manager.connect(websocket)
    try:
        while True:
            # Keep connection alive; ignore any client pings
            await websocket.receive_text()
    except WebSocketDisconnect:
        await plot_ws_manager.disconnect(websocket)
    except Exception:
        await plot_ws_manager.disconnect(websocket)


@app.get("/")
def read_root():
    return {"message": "Welcome to De Reality Spec API", "status": "ok"}


@app.get("/health")
@app.get("/healthz")
@app.get(API_V1_STR + "/health")
def healthcheck():
    return {"status": "ok"}
