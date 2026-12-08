# White-Label & Customization Guide (Replaceables)

This project is a **hybrid Public CMS + Internal REMS (Real Estate Management System)**:
- **Public CMS**: Manages landing copy, contact details, public estate showcase, and custom lead-capture funnel pages (`/pages/[slug]`) without editing code.
- **Internal REMS (`/portal`)**: Manages estates, prototypes, interactive SVG master plans, plot allocations, client installments, payment receipt verification, agent referral trees & commissions, staff HR/RBAC/attendance/tasks, Nodemailer email campaigns, legal letter templates, and audit logs.

Use this checklist when adapting the platform for another real estate company.

---

## 1. Live Database / UI Settings (No Code Changes Required)
Log into `/portal` -> **Website Setup (CMS)** (`PUT /api/v1/cms/settings`):
- `company_name`, `tagline`
- `contact_email`, `contact_phone`, `office_address`
- `hero_title`, `hero_subtitle`, `about_html`
- **Custom Pages** tab: add or edit marketing/funnel pages rendered at `/pages/<slug>`
- **CRM & Letters** (`CRMAndLetters.tsx`): customize Allocation, Provisional Allocation, Offer, and Employment letter templates, plus Debtor & Birthday email copy stored in PostgreSQL (`cms_settings`, `crm_settings`, `letter_templates`).

---

## 2. Visual Brand Assets (Images & Icons)
Replace these files directly while keeping the same filenames:
- `frontend/public/favicon.png` — Browser favicon
- `frontend/src/app/icon.png` — Next.js App Router icon
- `frontend/public/images/logo-mark.png` — Square/circular icon logo (Header, Footer, Portal Sidebar, Login)
- `frontend/public/images/logo-full.png` — Wide banner logo (`Register` / marketing)
- `frontend/public/images/hero-estate.jpg` — Public homepage Hero background image
- `frontend/public/images/estate-showcase.jpg` — Default fallback card image for estates without an uploaded photo

---

## 3. Colors, Theme & Typography
- `frontend/src/app/globals.css`:
  - `:root` (Light Mode) and `html.dark` (Dark Mode) CSS variables:
    - `--drs-canvas`, `--drs-canvas-subtle` (page and card backgrounds)
    - `--drs-border-light`, `--drs-border-faint`
    - `--drs-charcoal`, `--drs-charcoal-muted`, `--drs-charcoal-faint` (text inks)
    - `--drs-purple-brand`, `--drs-purple-deep`, `--drs-purple-soft` (primary brand accent color)
- `frontend/src/components/portal/Sidebar.tsx`: sidebar dark navy background (`bg-[#002244]`)
- `frontend/src/app/layout.tsx` & `frontend/tailwind.config.ts`: Google Fonts (`DM_Serif_Display`, `Outfit`) and status colors (`green-stat`, `amber-stat`, `red-stat`, `blue-stat`).

---

## 4. Currency, Locale & Corporate Bank Details
- `frontend/src/lib/format.ts`:
  - `fmtNgn` / `fmtNgnCompact` — change currency symbol (`₦`) and locale (`en-NG`)
  - `fmtDate` / `fmtDateTime` — date locale (`en-NG`)
- `backend/routers/letters.py`: update currency symbol (`₦`) in `generate_letter` amount formatting
- `frontend/src/app/(marketing)/register/page.tsx`:
  - Corporate transfer vault instructions (Account Name, Bank, Account Number displayed before receipt upload)
  - Amount label (`Amount Transferred (₦)`) and advisor confirmation text
- `frontend/src/app/portal/(secure)/map/page.tsx` & `frontend/src/components/portal/EstatesManager.tsx`: currency labels `(₦)`

---

## 5. Hardcoded Metadata, Emails, Referral Prefix & Seed Defaults
Replace these company names, domains, and starter strings when deploying for a new brand:

### Frontend
- `frontend/src/app/layout.tsx` — `metadata` (`title`, `description`, `keywords`, `openGraph`)
- `frontend/src/app/loading.tsx` — Loading text (`Loading De Reality Spec...`)
- `frontend/src/components/landing/CmsProvider.tsx` — `DEFAULT_SETTINGS` fallback before `/api/v1/cms/public` responds
- `frontend/src/app/(portal)/layout.tsx` — `<img alt="..." />`
- `frontend/src/app/portal/login/page.tsx` — Brand title, placeholder email (`admin@...`), footer security notice
- `frontend/src/app/api/nodemailer/send/route.ts` — Fallback sender name (`"De Reality Spec Ltd." <...>`)
- `frontend/src/components/portal/StaffAndTasks.tsx` — Placeholder referral code format (`e.g. DRS-MKT-01`)

### Backend
- `backend/core/config.py` — `PROJECT_NAME`
- `backend/main.py` — Root `/` health message
- `backend/core/seed.py` — Initial `CmsSetting`, sample `CmsPage` ("Careers at ..."), default CRM welcome/payment/birthday messages, default `LetterTemplate` HTML signatures, and starter database fallback URL
- `backend/models/all.py` — Column default strings on `CmsSetting`
- `backend/routers/cms.py` — Fallback dictionary in `get_public_cms`
- `backend/routers/auth.py` — Password reset email subject (`"De Reality Spec REMS — Password Reset"`) and referral code generation prefix (`DRS-` if customized)

---

## 6. Environment Variables (`backend/.env` & `frontend/.env.local` / Hosting)

### Backend (`backend/.env` or Render/Railway Env)
- `DATABASE_URL` — PostgreSQL async connection string (`postgresql+asyncpg://...`)
- `SECRET_KEY` — Strong random JWT signing secret
- `NODEMAILER_API_URL` — Full URL to `/api/nodemailer/send` (e.g. `http://127.0.0.1:3000/api/nodemailer/send` locally, or `https://<your-domain>/api/nodemailer/send` in production)
- `NODEMAILER_API_KEY` — Optional shared Bearer token matching frontend `NODEMAILER_API_KEY`
- `GOOGLE_DRIVE_FOLDER_ID` — Target Google Drive folder ID
- **Google Drive Auth (choose one)**:
  - Personal My Drive (OAuth): `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`
  - Workspace Shared Drive (Service Account): `GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE` (local path) or `GOOGLE_DRIVE_CREDENTIALS_JSON` (raw JSON string)

### Frontend (`frontend/.env.local` or Vercel Env)
- `BACKEND_INTERNAL_URL` — Origin of the FastAPI server used by `next.config.mjs` rewrites (defaults to `http://127.0.0.1:8000`)
- `NEXT_PUBLIC_API_URL` — Optional override (defaults to `/api/v1` same-origin proxy)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` — Nodemailer SMTP credentials
- `NODEMAILER_API_KEY` — Optional Bearer secret checked by `/api/nodemailer/send`
