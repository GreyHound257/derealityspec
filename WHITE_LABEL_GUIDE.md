# White-Label & Customization Guide (Replaceables)

This project is a **hybrid Public CMS + Internal REMS (Real Estate Management System)**:
- **Public CMS**: Manages landing copy, contact details, blog articles, public estate showcase, event/campaign registration pages, and custom funnel pages (`/pages/[slug]`) without editing code.
- **Internal REMS (`/portal`)**: Manages estates, prototypes, interactive SVG master plans (+ OpenCV blueprint digitization), plot allocations, client installments, payment receipt verification, multi-tier agent & external referral tracking + `/s/[code]` short links, staff HR/RBAC/attendance/tasks, Nodemailer email campaigns, legal letter templates, and audit logs.

Use this checklist when adapting the platform for another real estate company.

---

## 1. Live Database / UI Settings (No Code Changes Required)
Log into `/portal`:
- **Website Setup (CMS) → General, Branding, Bank & Letterheads** (`PUT /api/v1/cms/settings`):
  - **Identity & Theme:** `company_name`, `tagline`, `contact_email`, `contact_phone`, `office_address`, `logo_url`, `favicon_url`, `primary_color`, `accent_color`, `sidebar_color`, `referral_prefix`
  - **Currency & Bank Vault:** Linked `Display Currency` selector (`currency_symbol`, `currency_code`) and Primary / Secondary corporate bank transfer accounts (used automatically across public checkout `/register`, `/events/[slug]`, letters, and debtor reminders)
  - **Official Legal Letterheads:** `letterhead_mode` (`none`, `header_banner`, `full_page_bg`), `letterhead_url`, `letterhead_banner_align` (`full`, `left`, `center`, `right`), DB-persisted `letterhead_padding_top_mm` (`10`–`80`), `letterhead_padding_bottom_mm` (`10`–`60`), `letterhead_footer_text`, and interactive **Live A4 Letterhead & Margin Preview**
  - **Email Branding & Banners:** `email_banner_mode` (`brand_header`, `banner_only`, `banner_and_brand`), `email_banner_url`, and **Live Email Header Preview** (with automatic `/images/logo-mark.png` fallback and inline CID MIME attachment in `/api/nodemailer/send`)
  - **Commission Defaults & Site Copy:** `default_commission_tiers_json` (`0`, `1`, `2`, `3+` tiers), `hero_title`, `hero_subtitle`, `about_html`, `slider_interval_seconds`, `sliders_json`, `management_json`, `notification_prefs`
  - **Custom Pages** & **Blog Posts**: manage marketing funnel pages (`/pages/<slug>`) and articles (`/blog/<slug>`)
- **Events & Campaigns** (`EventsManager.tsx`): create registration landing pages (`/events/<slug>`), pick per-event `theme_preset` (`drs_purple`, `navy_cyan`, `crimson_promo`, `custom`), `accent_color`, `surface_mode` (`light`/`dark`), brochures, and email blast copy.
- **CRM & Letters** (`CRMAndLetters.tsx`): customize Allocation, Provisional Allocation, Offer, and Employment letter templates using the visual rich-text editor, plus Debtor & Birthday email copy stored in PostgreSQL (`cms_settings`, `crm_settings`, `letter_templates`).

---

## 2. Visual Brand Assets (Images & Icons)
Replace these files directly while keeping the same filenames (or update references):
- `frontend/public/favicon.png` & `frontend/public/apple-touch-icon.png` — Browser & iOS icons
- `frontend/src/app/icon.png` & `frontend/src/app/favicon.ico` — Next.js App Router icons
- `frontend/public/images/logo-mark.png` — Square/circular icon logo (Header, Footer, Portal Sidebar, Login)
- `frontend/public/images/logo-full.png` — Wide banner logo (Registration / marketing)
- `frontend/public/images/hero-estate.jpg` — Public homepage Hero background image
- `frontend/public/images/estate-showcase.jpg` — Default fallback card image for estates without an uploaded photo

---

## 3. Colors, Theme & Typography
- `frontend/src/app/globals.css`:
  - `:root` (Light Mode) and `html.dark` (Dark Mode) CSS variables (`--drs-canvas`, `--drs-canvas-subtle`, `--drs-border-light`, `--drs-border-faint`, `--drs-charcoal`, `--drs-charcoal-muted`, `--drs-charcoal-faint`, `--drs-purple-brand`, `--drs-purple-deep`, `--drs-purple-soft`)
- `frontend/src/components/portal/Sidebar.tsx`: sidebar dark navy background (`bg-[#002244]`)
- `frontend/src/lib/eventThemes.ts`: Event/Campaign preset palettes (`EVENT_THEME_PRESETS`, default accent `#003366`, descriptions)
- `frontend/src/app/layout.tsx` & `frontend/tailwind.config.ts`: Google Fonts (`DM_Serif_Display`, `Outfit`) and status colors (`green-stat`, `amber-stat`, `red-stat`, `blue-stat`).

---

## 4. Currency, Locale & Corporate Bank Defaults
Most currency, symbol, and corporate bank details are configured live inside **Website Setup → Branding, Bank & Letterheads** (`cms_settings`). Update these only for initial fallbacks before DB settings load:
- `frontend/src/lib/format.ts` — default currency/symbol helpers (`fmtCurrency`, `fmtNgn` / `fmtNgnCompact`) and `fmtDate` / `fmtDateTime`
- `backend/core/branding.py` — fallback bank details, `₦`/`NGN` defaults, and `branding` wrapper when `cms_settings` is empty
- `backend/models/all.py` & `frontend/src/components/landing/CmsProvider.tsx` — initial default strings before `/api/v1/cms/public` resolves

---

## 5. Hardcoded Metadata, Brand Strings, Referral Prefix & Seed Defaults
Replace these company names, domains, and starter strings when deploying for a new brand:

### Frontend
- `frontend/src/app/layout.tsx` — `metadata` (`title`, `description`, `keywords`, `openGraph`)
- `frontend/src/app/loading.tsx` & `frontend/src/app/(portal)/portal/loading.tsx` — Loading text (`Loading De Reality Spec...`)
- `frontend/src/components/landing/CmsProvider.tsx` — `DEFAULT_SETTINGS` fallback before `/api/v1/cms/public` responds
- `frontend/src/app/(portal)/layout.tsx` & `frontend/src/components/portal/Sidebar.tsx` — brand name & `<img alt="..." />`
- `frontend/src/app/portal/login/page.tsx` — Brand title, placeholder email, footer security notice
- `frontend/src/app/api/nodemailer/send/route.ts` — Fallback sender name (`"De Reality Spec Ltd." <...>`) when `SMTP_FROM` is unset
- `frontend/src/app/sitemap.ts` & `frontend/src/app/robots.ts` — Fallback production base URL (`NEXT_PUBLIC_SITE_URL`)
- `frontend/src/components/portal/StaffAndTasks.tsx`, `frontend/src/components/portal/AgentTree.tsx`, `frontend/src/components/portal/EventsManager.tsx`, `frontend/src/app/(marketing)/events/[slug]/page.tsx` — Referral code placeholder format (`DRS-MKT-01`, `DRS-REF-XXXX`)

### Backend
- `backend/core/config.py` — `PROJECT_NAME`
- `backend/main.py` — Root `/` welcome JSON message
- `backend/core/seed.py` — Initial `CmsSetting`, sample `CmsPage`, default CRM welcome/payment/birthday messages, default `LetterTemplate` HTML signatures, and sample Estates/Plots
- `backend/models/all.py` — Column default strings on `CmsSetting`
- `backend/routers/cms.py` — Fallback dictionary in `get_public_cms`
- `backend/routers/auth.py` — Password reset email subject
- `backend/core/referrals.py`, `backend/routers/referrals.py`, `backend/routers/events.py` — Referral prefix lookup (`DRS-REF-` / `RF3-`), welcome email subjects/signatures, and default `share_base_url`

---

## 6. Environment Variables (`backend/.env` & `frontend/.env.local` / Hosting)

### Backend (`backend/.env` or Railway Env)
- `DATABASE_URL` — PostgreSQL connection string (`postgresql+asyncpg://...`)
- `SECRET_KEY` — Strong random JWT signing secret (**minimum 32 characters required in production**)
- `ENVIRONMENT` — `development` locally or `production` in deployed environments (`RAILWAY_ENVIRONMENT` also triggers production checks)
- `TRUST_PROXY_HEADERS` — `true` behind Railway/Vercel reverse proxies for accurate client IP rate limiting
- `ALLOWED_ORIGINS` / `FRONTEND_URL` — Comma-separated allowed CORS origins (e.g. `https://your-domain.vercel.app`)
- `NODEMAILER_API_URL` — Full URL to `/api/nodemailer/send` (e.g. `http://127.0.0.1:3000/api/nodemailer/send` locally, or `https://<your-domain>/api/nodemailer/send` in production)
- `NODEMAILER_API_KEY` — Shared Bearer secret (must match frontend `NODEMAILER_API_KEY`; also authorizes cron calls to `/api/v1/crm/debtors/run-warnings` via `X-Cron-Secret`)
- `GOOGLE_DRIVE_FOLDER_ID` — Target Google Drive folder ID
- **Google Drive Auth (choose one)**:
  - Personal My Drive (OAuth): `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`
  - Workspace Shared Drive (Service Account): `GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE` (local path) or `GOOGLE_DRIVE_CREDENTIALS_JSON` (raw JSON string)

### Frontend (`frontend/.env.local` or Vercel Env)
- `BACKEND_INTERNAL_URL` — Origin of the FastAPI server used by `next.config.mjs` rewrites (defaults to `http://127.0.0.1:8000`)
- `NEXT_PUBLIC_API_URL` — Optional override (defaults to `/api/v1` same-origin proxy)
- `NEXT_PUBLIC_SITE_URL` — Canonical public frontend origin for `sitemap.ts` / `robots.ts`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` — Nodemailer SMTP credentials
- `NODEMAILER_API_KEY` — Shared Bearer secret checked by `/api/nodemailer/send` (required in production)
