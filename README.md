# De Reality Spec — Hybrid Public CMS & Real Estate Management System (REMS)

A full-stack monorepo combining an SEO-friendly **Public Marketing CMS & Investor Onboarding Site** (`Next.js 14` App Router + Tailwind CSS) with an isolated, role-gated **Internal Real Estate Management System (`/portal`)** (`FastAPI` + `SQLAlchemy AsyncIO` + `PostgreSQL`).

---

## Architecture Overview

- **Frontend (`frontend/`)**: Next.js 14 (App Router), React, TypeScript, Tailwind CSS, Dark/Light mode (`ThemeToggle.tsx`), and an internal Next.js API route (`/api/nodemailer/send`) for SMTP email dispatch via Nodemailer.
  - Same-origin API proxy configured in [next.config.mjs](frontend/next.config.mjs) (`/api/v1/*` and `/uploads/*` -> `BACKEND_INTERNAL_URL`).
  - Browser & server-side backend origin resolution in [backendUrl.ts](frontend/src/lib/backendUrl.ts) and [api.ts](frontend/src/lib/api.ts).
- **Backend (`backend/`)**: FastAPI (`main.py`), SQLAlchemy (`>=2.0.30` with `asyncpg`), Alembic migrations (`backend/alembic/versions`), Pydantic v2 validation, OpenCV SVG blueprint digitizer ([svg_tools.py](backend/core/svg_tools.py)), HTML sanitization (`nh3`) + safe SVG minification (`defusedxml`), and Google Drive / local private upload storage.
- **Database**: PostgreSQL (e.g., Neon) managed via Alembic migrations.

---

## Implemented Modules

### 1. Public Marketing Surface (CMS)
- **Dynamic Homepage (`/`)**: Hero sliders (configurable backend interval + frontend controls), metrics strip, featured estate showcase, trust pillars, and testimonials driven by `/api/v1/cms/public` and `/api/v1/estates/public`.
- **Blog (`/blog`, `/blog/[slug]`)**: Publishable, editable articles with server-side HTML sanitization.
- **Dynamic Funnel Pages (`/pages/[slug]`)**: Custom CMS landing pages with optional lead submission forms.
- **Events & Campaigns (`/events`, `/events/[slug]`)**: Public webinar/promo registration pages with customizable themes ([eventThemes.ts](frontend/src/lib/eventThemes.ts)), optional slot caps, countdown timers, paid ticket receipt upload, optional referral tracking, and short links (`/s/[code]`).
- **Two-Step Client Registration (`/register`)**: Referral cookie/link capture (`?ref=`), purpose selection (Inquiry vs Land Purchase/Deposit), multiple proof-of-transfer receipt uploads, and pending verification routing.

### 2. Internal REMS Portal (`/portal`)
- **Estates & Interactive Visual Plot Tracker (`/portal` & `/portal/map`)**:
  - Estate CRUD, prototype definitions, bulk plot generation, optional `Reg. No` (`allocation_ref`), per-estate variable commission tiers (`0`, `1`, `2`, `3+` tiers), and automated land size calculation from plots.
  - Interactive SVG master plan viewer with WebSocket real-time live sync (`/api/v1/ws/plots`), color-coded availability (`available`, `reserved`, `pending`, `sold`, `revoked`), hover tooltips, click-to-manage modals, and OpenCV raster-to-SVG blueprint digitization (`POST /api/v1/estates/{id}/svg/digitize`).
- **Spreadsheet Migration & Monthly Sheet Importer (`/api/v1/imports`)**:
  - Supports multi-tab `.xlsx`/`.xlsm` and `.csv` workbooks (1 Estate w/ Month tabs, 1 Month w/ Estate tabs, or Mixed sheets) with saved column mapping presets, optional `Reg. No`, full cutover migration (`TOTAL PAID TD`/`BF`, remaining balance schedules, `D&D / INF`, `LATE PENALTY`), and incremental monthly sync (`PAID MTD`).
- **Client & Installment Management**: Client directory, property assignment with row-locked allocation (`SELECT ... FOR UPDATE`), multi-frequency installment schedule generator (`outright`, `weekly`, `biweekly`, `monthly`, `bimonthly`, `quarterly`, `yearly`, `custom`), service fee tracking (`ServicePayment`), and debtor classification (`overdue`, `due`, `in_future`, `no_due_date`) with configurable penalties.
- **Financial & Receipt Verification**: Private local receipt storage (`backend/private_uploads/receipts`) and Google Drive integration, manual payment approval/rejection workflow, office expenses ledger, and multi-tier referral commission accrual (`AgentPay` across Staff & External Referrers). *(Note: automated Korapay gateway webhooks/split-payments remain unimplemented as a future optional add-on.)*
- **Multi-Tier Referrals & Short Links**: Staff referral leaderboard & tree (`/agents/tree`), External Referrers management (`/referrals/external`) with welcome link emailing, and `/s/[code]` short URL generator.
- **CRM, Visual Email Composer, Branded Emails & Letterhead Engine**:
  - Visual Rich-Text composer ([RichTextEditor.tsx](frontend/src/components/portal/RichTextEditor.tsx)) for CRM emails, letter templates, and event email blasts, plus progressive **`To:`** recipient preview (`View more`) in Email Dispatch.
  - Responsive company-branded HTML emails via Nodemailer (`/api/v1/crm/email/send` & `/api/nodemailer/send`) with automatic logo + optional email banner inline CID attachment embedding, email outbox logs, birthday tracking, and debtor warning automation (`POST /api/v1/crm/debtors/run-warnings`).
  - Dynamic HTML legal letter generator (`/api/v1/letters/templates/{id}/generate`) supporting uploaded company letterhead banners/full-page A4 stationery, customizable alignment (`full`/`left`/`center`/`right`), top/bottom `mm` padding with live A4 preview, and built-in corporate framing.
- **Branding, Bank & Letterhead System Setup**: Configure Company Logo, Brand Colors, Referral Code Prefix, Bank Transfer Vault accounts, linked Currency dropdown, Default Commission Tiers, Email Header Banner, and Letterhead stationery directly in **Website Setup (CMS) -> Branding, Bank & Letterheads**.
- **HR Operations, RBAC & Audit Trail**:
  - Role matrix with 26+ granular permission keys, organizational rank enforcement (`Super Admin` / `Executive` / `HOD` / `Staff`), clock-in/out attendance, daily routines, leave requests, tasks, and internal memos.
  - Immutable `audit_logs` timeline for security-sensitive mutations.

---

## Security Controls

- **Server-Side Sessions (`user_sessions`)**: HttpOnly + SameSite cookies backed by database session rows (`core/security.py`), enforcing server-side **15-minute idle timeouts for privileged/financial accounts** and **30-minute idle timeouts for standard accounts**, plus absolute expiration and instant revocation on logout, password reset/change, or deactivation.
- **CSRF Protection**: Double-submit `csrf_token` cookie validated via `X-CSRF-Token` header on state-changing cookie-authenticated requests.
- **Startup Secret Enforcement**: When running in production (`ENVIRONMENT=production` / `RAILWAY_ENVIRONMENT`), the backend refuses to boot if `SECRET_KEY` is missing, uses the default placeholder, or is shorter than 32 characters.
- **Upload & Content Hardening**: Magic-byte MIME verification + EXIF stripping ([uploads.py](backend/core/uploads.py)), `nh3` HTML sanitization + `defusedxml` SVG checks ([sanitize.py](backend/core/sanitize.py)), private receipt isolation (`/api/v1/payments/receipts/local/...`), and per-endpoint rate limiting ([rate_limit.py](backend/core/rate_limit.py)).

---

## Documentation

- **Local Setup & Development**: See [LOCAL_DEV.md](LOCAL_DEV.md)
- **White-Label & Company Customization Checklist**: See [WHITE_LABEL_GUIDE.md](WHITE_LABEL_GUIDE.md)
- **Subdirectory Guides**: [backend/README.md](backend/README.md) · [frontend/README.md](frontend/README.md)

---

## Production Deployment Summary (Vercel + Railway + Neon)

1. **Database (Neon / PostgreSQL)**:
   - Provision a PostgreSQL database and run migrations from `backend/`:
     ```bash
     alembic upgrade head
     ```
2. **Backend (Railway)**:
   - Root Directory: `backend`
   - Start command configured in [railway.json](backend/railway.json) and [Procfile](backend/Procfile): `uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}` (healthcheck: `/health`).
   - Required Environment Variables:
     - `DATABASE_URL` (`postgresql+asyncpg://...` or `postgres://...`, normalized in [database.py](backend/core/database.py))
     - `SECRET_KEY` (strong random string, **minimum 32 characters**)
     - `FRONTEND_URL` / `ALLOWED_ORIGINS` (your deployed Vercel domain(s), comma-separated)
     - `NODEMAILER_API_URL` (`https://<your-vercel-domain>/api/nodemailer/send`)
     - `NODEMAILER_API_KEY` (must **exactly match** the Vercel `NODEMAILER_API_KEY`)
     - `TRUST_PROXY_HEADERS=true` (when behind Railway/Vercel proxies)
     - Optional Google Drive OAuth (`GOOGLE_DRIVE_FOLDER_ID`, `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`) or Shared Drive Service Account (`GOOGLE_DRIVE_CREDENTIALS_JSON`).
3. **Frontend (Vercel)**:
   - Root Directory: `frontend`
   - Required Environment Variables:
     - `BACKEND_INTERNAL_URL` (your deployed Railway backend origin, e.g. `https://your-backend.up.railway.app`)
     - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
     - `NODEMAILER_API_KEY` (must **exactly match** Railway's `NODEMAILER_API_KEY` so email dispatch does not fail with `HTTP 401`)
