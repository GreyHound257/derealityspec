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
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with AsyncSessionLocal() as db:
        await run_seed(db)
    yield


app = FastAPI(title=PROJECT_NAME, description="Enterprise REMS & CMS API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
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


@app.get("/")
def read_root():
    return {"message": "Welcome to De Reality Spec API", "status": "ok"}
