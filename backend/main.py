import asyncio
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from core.config import PROJECT_NAME, API_V1_STR, UPLOAD_DIR
from core.database import AsyncSessionLocal
from core.seed import run_seed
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

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys([*_default_origins, *_extra_origins])),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(NormalizeTrailingSlashMiddleware, fastapi_app=app)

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


@app.get("/")
def read_root():
    return {"message": "Welcome to De Reality Spec API", "status": "ok"}


@app.get("/health")
@app.get("/healthz")
@app.get(API_V1_STR + "/health")
def healthcheck():
    return {"status": "ok"}
