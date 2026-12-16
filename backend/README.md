# Backend (`FastAPI` + `PostgreSQL` + `Alembic`)

The backend API powers the REMS portal, public CMS endpoints, SVG digitization, spreadsheet imports, WebSocket plot sync, and automated CRM/letter generation.

## Directory Layout
- `main.py` — FastAPI application setup, CORS/security headers middleware, WebSocket `/api/v1/ws/plots` endpoint, `/health`, and static `/uploads` mount (excluding private receipts).
- `core/` — Database setup (`database.py`), auth/RBAC/session idle timeouts (`security.py`), brand/stationery/email wrapper (`branding.py`), multi-tier commissions (`commissions.py`), multi-frequency installment schedules (`payment_plans.py`), Excel/CSV sheet importer (`sheet_importer.py`), OpenCV raster-to-SVG digitizer (`svg_tools.py`), HTML/SVG sanitization (`sanitize.py`), Google Drive client (`gdrive.py`), seed data (`seed.py`), and WebSocket broadcast hub (`ws_hub.py`).
- `models/all.py` — SQLAlchemy AsyncIO models.
- `schemas/` — Pydantic v2 request/response schemas.
- `routers/` — API route modules mounted under `/api/v1`.
- `alembic/versions/` — Database schema migrations (current head: `g7b8c9d0e1f2`).

## Common Commands
```powershell
# Activate virtual environment (Windows PowerShell)
.\venv\Scripts\Activate.ps1

# Apply PostgreSQL migrations
alembic upgrade head

# Check current migration revision
alembic current

# Run API locally
uvicorn main:app --reload --port 8000

# Syntax check all backend modules
python -m compileall -q main.py core models routers schemas seed.py
```

See root [README.md](../README.md), [LOCAL_DEV.md](../LOCAL_DEV.md), and [WHITE_LABEL_GUIDE.md](../WHITE_LABEL_GUIDE.md) for environment variables and deployment setup.
