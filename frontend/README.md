# Frontend (`Next.js 14` App Router + `Tailwind CSS`)

The frontend serves both the SEO-optimized public marketing website (`/`, `/blog`, `/events`, `/pages/[slug]`, `/register`, `/s/[code]`) and the gated internal REMS portal (`/portal`, `/portal/map`, `/portal/login`).

## Key Structure
- `src/app/` — Next.js App Router pages and API routes, including `/api/nodemailer/send` (SMTP dispatch with automatic inline CID embedding for local/Drive brand logos and email banners).
- `src/components/landing/` — Public marketing sections, `CmsProvider.tsx` (live branding/CSS variable injection), `Header.tsx`, and `Footer.tsx`.
- `src/components/portal/` — REMS modules (`EstatesManager.tsx`, `PlotTracker.tsx`, `ClientsManager.tsx`, `SalesPayments.tsx`, `SpreadsheetImporter.tsx`, `AgentPayLedger.tsx`, `CRMAndLetters.tsx`, `EventsManager.tsx`, `CMSSetup.tsx`, `RichTextEditor.tsx`, `StaffAndTasks.tsx`, `AuditLogView.tsx`).
- `src/lib/` — API client (`api.ts`), backend origin helper (`backendUrl.ts`), currency/date formatters (`format.ts`), event theme presets (`eventThemes.ts`), HTML/SVG sanitizer (`sanitize.ts`), and WebSocket plot sync hook (`usePlotLiveSync.ts`).
- `next.config.mjs` — Security headers and same-origin rewrites (`/api/v1/*` and `/uploads/*` → `BACKEND_INTERNAL_URL`).

## Common Commands
```powershell
# Start local development server
npm run dev

# Typecheck safely while dev server is running
npx tsc --noEmit

# Production build (stop `npm run dev` first to avoid mixing `.next/` chunks)
npm run build
```

See root [README.md](../README.md), [LOCAL_DEV.md](../LOCAL_DEV.md), and [WHITE_LABEL_GUIDE.md](../WHITE_LABEL_GUIDE.md) for full configuration and `.env.local` setup.
