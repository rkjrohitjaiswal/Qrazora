# Qrazora — Development Status

**Last Updated:** 2026-12-15
**Mission:** Multi-User Dynamic QR SaaS Platform (All 6 Phases Complete — Admin Control Center & Security Hardening Verified).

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

### Milestone 6: SaaS Phase 1 — Multi-User Foundation & Authentication
- [x] Database models (`src/models/User.ts`, `src/models/VerificationToken.ts`, `src/models/AuditLog.ts`) with TTL & compound indexes
- [x] Backward-compatible `AppSession` (`userId`, `ownerId`, `role`, `planId`, `tokenVersion`) & bcryptjs password hashing (`src/lib/auth.ts`)
- [x] Email provider abstraction (`src/lib/email.ts`) with Resend HTTPS support & safe unconfigured fallback
- [x] Customer auth & recovery APIs (`/api/auth/register`, `/api/auth/signin`, `/api/auth/verify-email`, `/api/auth/resend-verification`, `/api/auth/forgot-password`, `/api/auth/reset-password`, session-revoking `/api/auth/logout`)
- [x] Auth & Workspace UI (`/signup`, `/login`, `/forgot-password`, `/reset-password`, `/verify-email`, `/dashboard` via `src/components/UserDashboard.tsx`)
- [x] Role-separated authorization (`requireVerifiedAuthApi()` enforcing `EMAIL_NOT_VERIFIED` 403 on `/api/qr` & `/api/qr/[id]` for unverified customers, `/admin` restricted to `role === 'admin'`, legacy `/admin/login` & `/r/[shortCode]` preserved)
- [x] Phase 1 verification (`npm test`: 19/19 passing across 3 suites, `npm run typecheck`: 0 errors, `npm run build`: exited 0)

### Milestone 7: SaaS Phase 2 — Customer Dashboard & QR Management
- [x] `Folder` model (`src/models/Folder.ts`) + backward-compatible `QrCode` `qrType` & `folderId` fields and compound indexes (`src/models/QrCode.ts`)
- [x] Plan quota & usage enforcement (`src/lib/entitlements.ts`)
- [x] Server-side search, filters, pagination, aggregation stats, duplicate & bulk operations (`src/lib/qr-service.ts`, `src/lib/folder-service.ts`)
- [x] Protected APIs (`/api/qr` paginated, `/api/qr/[id]/duplicate`, `/api/qr/bulk`, `/api/folders`, `/api/folders/[id]`, `/api/account`)
- [x] Responsive `DashboardShell`, Grid/List QR library, Folder bar, Bulk toolbar, & `/dashboard/settings` (`src/components/DashboardShell.tsx`, `src/components/UserDashboard.tsx`, `src/components/AccountSettings.tsx`)
- [x] Phase 2 verification (`npm test`: 22/22 passing across 4 suites, `npm run typecheck`: 0 errors, `npm run build`: exited 0)

### Milestone 8: SaaS Phase 3 — Advanced QR Engine & Studio
- [x] 10 QR types (`url`, `vcard`, `wifi`, `email`, `phone`, `sms`, `text`, `whatsapp`, `upi`, `multilink`) + Static vs. Dynamic modes (`src/lib/qr-payload.ts`, `src/lib/validation.ts`)
- [x] Dynamic expiration (`expiresAt`), scan limits (`maxScans`), bcrypt password protection (`passwordHash`), `.vcf` download, and multi-link landing pages (`src/app/r/[shortCode]/route.ts`, `src/lib/qr-service.ts`)
- [x] Secure logo upload with magic-byte validation, SVG sanitization, and `LogoAsset` storage (`src/lib/svg-sanitizer.ts`, `src/models/LogoAsset.ts`, `/api/qr/upload-logo`, `/api/assets/logo/[id]`)
- [x] Studio upgrades: gradients, frames, CTA labels, typed forms, dynamic controls, PNG/SVG export & print sheet (`src/components/QrStudio.tsx`)
- [x] Phase 3 verification (`npm test`: 27/27 passing across 5 suites, `npm run typecheck`: 0 errors, `npm run build`: exited 0)

### Milestone 9: SaaS Phase 4 — Analytics Engine & Reporting
- [x] Privacy-first UA, Vercel geo header, referrer host & IP hash parser (`src/lib/analytics-parser.ts`)
- [x] `ScanDailyStat` model (`src/models/ScanDailyStat.ts`) & additive `ScanEvent` fields/indexes (`src/models/ScanEvent.ts`) with idempotent `rebuildDailyStatForDate()`
- [x] Indexed analytics aggregation & CSV export (`src/lib/analytics-service.ts`, `src/lib/entitlements.ts` retention & CSV gates)
- [x] Protected analytics APIs (`/api/analytics/{overview,timeline,devices,locations,referrers,export,qr/[id]}`) & `/api/admin/analytics`
- [x] Analytics Dashboard & QR Detail UI (`/dashboard/analytics`, `/dashboard/qr/[id]`)
- [x] Phase 4 verification (`npm test`: 29/29 passing across 6 suites, `npm run typecheck`: 0 errors, `npm run build`: exited 0)

### Milestone 10: SaaS Phase 5 — Subscriptions, Billing & Payments
- [x] `Subscription`, `PaymentTransaction`, & `WebhookEvent` models (`src/models/Subscription.ts`, `src/models/PaymentTransaction.ts`, `src/models/WebhookEvent.ts`)
- [x] 4-tier plan system (`Free`, `Starter`, `Pro`, `Business`) with QR & monthly scan quota checks (`src/lib/entitlements.ts`)
- [x] Razorpay (INR) & Stripe (USD) provider abstractions with HMAC/timing-safe signature verification (`src/lib/billing-providers.ts`, `src/lib/billing-service.ts`)
- [x] Billing, webhook, & admin billing APIs (`/api/billing/{plans,status,checkout,razorpay/verify,cancel}`, `/api/webhooks/{stripe,razorpay}`, `/api/admin/billing`)
- [x] Public `/pricing` & customer `/dashboard/billing` UI with invoice history & cancellation flow
- [x] Phase 5 verification (`npm test`: 33/33 passing across 7 suites, `npm run typecheck`: 0 errors, `npm run build`: exited 0)
- [x] Phase 5 security remediation: `CheckoutOrder` server-side Razorpay order binding, `processing`/`processed`/`failed` webhook retry reliability, `syncUserSubscriptionExpiry()`, Stripe `invoice.paid` renewals, full/partial refunds, Razorpay `subscription.cancelled`/`halted`, out-of-order failure protection, and unique 32-bit hex invoice numbers

### Milestone 11: SaaS Phase 6 — Admin Control Center & Security Hardening
- [x] `PlatformSetting` model & service (`src/models/PlatformSetting.ts`, `src/lib/platform-settings.ts`) with audited updates
- [x] Admin Control Center services (`src/lib/admin-service.ts`): real-DB overview metrics, user management with self-protection & last-admin guard, global QR moderation without secret leakage, subscriptions, payments, and audit logs
- [x] Security hardening: `verifySameOrigin()` CSRF check (`src/lib/csrf.ts`), Upstash Redis REST distributed rate limiter with in-memory fallback (`src/lib/rate-limit.ts`), CSP & HSTS headers (`next.config.ts`), and redirect-preserving scan quota policy (`src/lib/qr-service.ts`)
- [x] Admin APIs (`/api/admin/{overview,users,users/[id],qrs,qrs/[id],subscriptions,payments,settings,audit-logs}`)
- [x] Responsive `AdminShell` & 9 Admin UI routes (`/admin`, `/admin/users`, `/admin/users/[id]`, `/admin/qrs`, `/admin/subscriptions`, `/admin/payments`, `/admin/analytics`, `/admin/settings`, `/admin/audit-logs`)
- [x] Phase 6 verification (`npm test`: 40/40 passing across 9 suites, `npm run typecheck`: 0 errors, `npm run build`: exited 0)
- [x] Final Production Hardening: `checkDistributedRateLimit()` wired across all API & redirect routes, `verifySameOrigin()` CSRF checks across all cookie-authenticated mutating routes, Razorpay Checkout JS modal + hardened CSP, and full `PlatformSetting` enforcement (`maintenanceMode`, `announcementBanner`, `freePlanMaxMonthlyScans`, `maxLogoSizeKb`)

### Milestone 12: UI/UX Redesign (Step 1 — Customer Dashboard & Shared Components)
- [x] Adopted approved light SaaS design system tokens in `src/app/globals.css` and `src/app/layout.tsx` (`#F7F8FC` canvas, `#FFFFFF` surface, `#2457D6` primary, `#13A895` accent, `#17243A` text, `#E8EDF5` borders, `#FFF3DF` warning, `#E6F7EF` success) with shared `.saas-card`, `.saas-card-subtle`, `.saas-input`, `.saas-btn-primary`, and `.saas-btn-secondary` utilities
- [x] Redesigned `AnnouncementBanner.tsx`, `DashboardShell.tsx` (sidebar navigation with Dashboard, My QRs, Folders, Analytics, Billing, Settings, Admin Console entry, and bottom Plan card), `UserDashboard.tsx` (welcome header, notification/profile controls, QR creation hero, KPI cards, 14-day scan trend chart, Plan & Usage card, Quick Action cards, Folders bar, Grid/List QR library, loading skeletons, empty states, and confirmation modals), `AccountSettings.tsx`, `AnalyticsDashboard.tsx`, `QrAnalyticsDetail.tsx`, and `BillingDashboard.tsx`
- [x] Updated `src/app/dashboard/page.tsx` to supply `uniqueScanners`, 14-day `timeline`, and `monthlyScans` to `UserDashboard`
- [x] Fixed critical runtime & Next.js 16 prerender errors:
  - `src/lib/error-logger.ts`: added `isLogging` re-entrancy guard, safe error-property readers, `try/catch` around formatting and `console.error`, and an Edge-safe `console.warn`/`console.log` fallback logger to prevent `RangeError: Maximum call stack size exceeded`
  - `src/lib/platform-settings.ts`: replaced `Date.now()` prerender-blocking cache checks with Next.js 16 `'use cache'` + `cacheLife({ revalidate: 30, expire: 3600 })` + `cacheTag('platform-settings')` + `revalidateTag('platform-settings', { expire: 0 })` (with `performance.now()` in-memory cache for Vitest), and updated `src/app/dashboard/{analytics,billing,settings,qr/[id]}/page.tsx` Suspense fallbacks to `#F7F8FC`
- [x] Verified with `npm test` (43/43 passing across 9 suites), `npm run typecheck` (0 errors), `npm run build` (Next.js 16.5.0 Turbopack, exited 0 with zero prerender or Edge warnings), and live `localhost:3000` dev-server checks across `/dashboard`, `/dashboard/analytics`, `/dashboard/billing`, `/dashboard/settings`, and `/admin`
- [ ] Remaining UI redesign scope (Step 2+): public landing page (`/`), `/pricing`, auth pages (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`), and admin pages (`/admin/*`)

### Milestone 13: Secure One-Time Admin Setup & Email/Password Admin Authentication
- [x] Added `AdminSetupState` singleton model (`src/models/AdminSetupState.ts`) with unique `key: 'primary'` index, `claimed` lock, and hashed expiring one-time setup token fields
- [x] Implemented `src/lib/admin-setup.ts` (`isAdminSetupAvailable()`, `issueAdminSetupToken()`, `claimFirstAdminSetup()`) with SHA-256 token hashing, `timingSafeEqual` verification, atomic MongoDB claim, and duplicate-email customer-elevation protection
- [x] Added `scripts/generate-admin-setup-token.mjs` (`npm run admin:setup-token`) for safe CLI generation of 30-minute one-time setup tokens
- [x] Added `GET /api/admin/setup/status` (`{ setupAvailable }` boolean-only, `no-store`) and `POST /api/admin/setup` (CSRF + strict rate limit + `adminSetupSchema` + bcrypt hashing + `AuditLog` + DB admin `AppSession` cookie)
- [x] Updated `POST /api/auth/login` to authenticate database administrators via email & password (`User.role === 'admin'`, `status !== 'suspended'`, `tokenVersion` revocation, `admin.login` audit log) while preserving backward-compatible legacy env-admin login during migration (`ADMIN_LEGACY_LOGIN_ENABLED !== 'false'`)
- [x] Built `/admin/setup` (`src/app/admin/setup/page.tsx`, `src/components/admin/AdminSetupClient.tsx`) using the approved light SaaS design system (`#F7F8FC`, `#FFFFFF`, `#2457D6`, `#13A895`, `#17243A`, `#E8EDF5`), redirecting to `/admin/login` once claimed; updated `/admin/login` and added Administrator Password Change to `/admin/settings`
- [x] Verified with `npm test` (49/49 passing across 10 suites including `src/__tests__/admin-setup.test.ts`), `npm run typecheck` (0 errors), and `npm run build` (Next.js 16.5.0 Turbopack, exited 0)

## Remaining Deployment Steps (User Action)
1. Create `.env.local` in the project root (copied from `.env.example`) with your live `MONGODB_URI`, permanent `NEXT_PUBLIC_APP_URL` (e.g. `https://qrazora.com`), `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `ADMIN_SESSION_SECRET` (32+ chars) — or pull them from Vercel (`vercel env pull .env.local` if configured on Vercel).
2. Re-run `npm run verify:env` to confirm the live MongoDB Atlas ping and run the live end-to-end admin login, QR creation, HTTP 302 redirect, edit, pause/resume, and scan event checks before deploying.
