# Local Development Guide

This guide covers running the De Reality Spec CMS & REMS monorepo locally.

## Prerequisites
- **Node.js** (v20+)
- **Python** (v3.12+)
- **PostgreSQL** (local instance or Neon PostgreSQL database)

---

## 1. Backend Setup (`FastAPI`)

1. Open a terminal in `backend/` and create/activate a virtual environment:

   ```powershell
   cd backend
   python -m venv venv
   .\venv\Scripts\Activate.ps1
   ```
   *(On macOS/Linux: `source venv/bin/activate`)*

2. Install all backend dependencies from `requirements.txt`:

   ```bash
   pip install -r requirements.txt
   ```

3. Create `backend/.env` with at minimum:

   ```env
   DATABASE_URL=postgresql+asyncpg://user:password@localhost:5432/derealityspec
   SECRET_KEY=replace-with-a-strong-random-key-at-least-32-chars
   NODEMAILER_API_URL=http://127.0.0.1:3000/api/nodemailer/send
   NODEMAILER_API_KEY=local-dev-nodemailer-secret
   ```

   - *Note*: `backend/core/database.py` automatically normalizes `postgres://` and `postgresql://` URLs for `asyncpg`.
   - *Production rule*: In production (`ENVIRONMENT=production` or `RAILWAY_ENVIRONMENT` set), `SECRET_KEY` **must be at least 32 characters** and not the default placeholder, or the API will refuse to start.

---

## 2. Database Migrations & Seed Data

Apply all Alembic migrations:

```bash
cd backend
alembic upgrade head
```

If you modify SQLAlchemy models in `backend/models/all.py`, generate a new migration:

```bash
alembic revision --autogenerate -m "Description of change"
```

When the FastAPI server boots, `run_seed(db)` (`backend/core/seed.py`) runs during app startup and seeds baseline RBAC roles (if empty), default CMS/CRM settings, sample estates/plots (if empty), and default legal letter templates.

---

## 3. Running the Backend Server

Start FastAPI on port `8000`:

```bash
cd backend
uvicorn main:app --reload --port 8000
```

- Health check: [http://127.0.0.1:8000/health](http://127.0.0.1:8000/health)
- OpenAPI Docs: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)

---

## 4. Frontend Setup (`Next.js`)

1. Copy `frontend/.env.local.example` to `frontend/.env.local` and fill in your values:

   ```env
   BACKEND_INTERNAL_URL=http://127.0.0.1:8000

   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=your-email@gmail.com
   SMTP_PASS=your-16-char-app-password
   SMTP_FROM="De Reality Spec Ltd." <your-email@gmail.com>
   NODEMAILER_API_KEY=local-dev-nodemailer-secret
   ```

   *(Keep `NODEMAILER_API_KEY` identical between `backend/.env` and `frontend/.env.local` so backend-to-frontend mail relay calls succeed.)*

2. Install dependencies and run the dev server:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

- Public website: [http://localhost:3000](http://localhost:3000)
- REMS Portal login: [http://localhost:3000/portal/login](http://localhost:3000/portal/login)

---

## 5. Verification Commands

- **Backend syntax check**:
  ```bash
  cd backend
  python -m compileall -q main.py core models routers schemas
  ```
- **Frontend typecheck & production build**:
  ```bash
  cd frontend
  npx tsc --noEmit
  npm run build
  ```
  *(Important: Stop `npm run dev` before running `npm run build`, because both share `frontend/.next/`. If you ran a production build while `next dev` was active and see a webpack chunk error in the browser, stop the dev server, delete `frontend/.next`, and restart `npm run dev`. For quick checks while `next dev` is running, use `npx tsc --noEmit`.)*
- **Initial Staff/Admin Account**:
  - Note that `POST /api/v1/users/` and `POST /api/v1/staff/` require an authenticated administrator (`assert_can_manage_account`).
  - On a brand-new database without any admin user yet, create your first Super Admin directly via a temporary bootstrap script or SQL insert with a bcrypt hash from `core.security.get_password_hash(...)`, then log in at `/portal/login` and manage all subsequent accounts in **Staff & Roles**.
