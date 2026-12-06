# Qrazora — Development Status

**Last Updated:** 2026-12-06
**Mission:** Production-ready Dynamic QR Generator MVP (Immediate priority: permanent dynamic QR code for a visiting card).

## Architecture & Tech Stack
- **Framework:** Next.js 16.5.0 (App Router, TypeScript, Turbopack, Cache Components)
- **Styling:** Tailwind CSS v4 (Qrazora dark copper theme: `#090A0C` bg, `#151619` panels, `#E87945` primary, `#A84E32` secondary, `#F3F0ED` text)
- **Database:** MongoDB Atlas + Mongoose (`QrCode`, `ScanEvent`)
- **QR Libraries:** `qr-code-styling` (Studio live preview, PNG/SVG export) + `qrcode` (verified SVG generation)
- **Validation & Security:** `zod`, `jose` (HTTP-only signed admin session cookies), timing-safe credential verification, in-memory sliding-window rate limiter, crypto-random short codes (`crypto.randomBytes`), SSRF/XSS URL validation

## Milestone Progress

### Milestone 1: Project Scaffold & Dependencies
- [x] Inspect workspace and initialize Next.js App Router + TypeScript + Tailwind
- [x] Install `mongoose`, `zod`, `qrcode`, `qr-code-styling`, `lucide-react`, `jose`, `vitest`, `mongodb-memory-server`
- [x] Configure `.env.example` and `vitest.config.ts`

### Milestone 2: Phase 1 — Dynamic QR Engine
- [x] MongoDB connection helper (`src/lib/db.ts`) with safe error handling
- [x] Mongoose models (`src/models/QrCode.ts`, `src/models/ScanEvent.ts`)
- [x] Zod validation & SSRF/open-redirect URL safety checks (`src/lib/validation.ts`)
- [x] Cryptographic shortCode generator (`src/lib/shortcode.ts`)
- [x] Rate limiter (`src/lib/rate-limit.ts`)
- [x] `/r/[shortCode]` HTTP 302 redirect + scan event recording + pause/resume handling (`src/app/r/[shortCode]/route.ts`)

### Milestone 3: Phase 3 — Admin Authentication & APIs
- [x] Admin session auth (`src/lib/auth.ts`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`)
- [x] Protected QR CRUD APIs (`/api/qr`, `/api/qr/[id]`) with ownership checks
- [x] Safe `/api/health` endpoint

### Milestone 4: Phase 2 & 3 — QR Studio & Admin UI
- [x] Qrazora dark copper UI shell & navigation (`src/components/Navbar.tsx`, `src/app/globals.css`)
- [x] QR Studio (`src/components/QrStudio.tsx`): live preview, URL QR generation, custom colors, logo upload, size & margin controls, PNG/SVG export, print-friendly visiting-card output, temporary deployment URL warning
- [x] Admin Dashboard (`src/app/admin/login/page.tsx`, `src/app/admin/page.tsx`, `src/components/AdminDashboard.tsx`): login, create/manage QR codes, edit destinations without changing QR code, pause/resume, delete with confirmation safeguard, view scan counts & status

### Milestone 5: Verification & Testing
- [x] Automated test suite (`npm test`: 8/8 passing in `src/__tests__/qr-engine.test.ts` with `mongodb-memory-server`)
- [x] TypeScript check (`npm run typecheck`: 0 errors)
- [x] Production build (`npm run build`: exited 0)
- [x] Live local server route smoke check (`/`, `/admin/login`, `/api/qr` auth guard, `/r/[shortCode]` validation)
- [ ] Live production verification (`npm run verify:env` failed: `.env.local` not present in workspace; `MONGODB_URI`, `NEXT_PUBLIC_APP_URL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` are unset locally)

## Remaining Deployment Steps (User Action)
1. Create `.env.local` in the project root (copied from `.env.example`) with your live `MONGODB_URI`, permanent `NEXT_PUBLIC_APP_URL` (e.g. `https://qrazora.com`), `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `ADMIN_SESSION_SECRET` (32+ chars) — or pull them from Vercel (`vercel env pull .env.local` if configured on Vercel).
2. Re-run `npm run verify:env` to confirm the live MongoDB Atlas ping and run the live end-to-end admin login, QR creation, HTTP 302 redirect, edit, pause/resume, and scan event checks before deploying.
