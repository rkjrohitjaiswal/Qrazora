# Qrazora — SaaS Architecture Audit & Development Roadmap

**Product:** Qrazora — Global Dynamic QR Code SaaS  
**Tagline:** *Make Every Scan Count.*  
**Live Website:** https://qrazora.rohitkumarjaiswal.in  
**Repository:** https://github.com/rkjrohitjaiswal/Qrazora  
**Audit Date:** 2026-12-14  
**Status:** Production Hardened (All 6 SaaS Phases & Final Audit Remediations Complete) — Ready for Deployment Review

---

## Non-Negotiable Constraints

1. **Zero breaking changes** to existing `/r/[shortCode]` redirect URLs or HTTP 302 behavior.
2. **Preserve existing admin authentication** (`ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`, `/admin/login`, `qrazora_session`).
3. **Preserve all existing database records** (`QrCode` documents with `ownerId: 'admin'` and all `ScanEvent` history).
4. **Do not delete or replace working features** (`QrStudio`, `AdminDashboard`, print-ready visiting card mode, PNG/SVG export).
5. **Never expose secrets or environment variables** and never mutate production data during development/testing.
6. **Phased, verifiable delivery** — each phase is independently testable via Vitest, TypeScript (`tsc --noEmit`), and Next.js build.

---

## 1. Existing Architecture Report

### Stack & Runtime Baseline (Verified)
- **Framework:** Next.js `16.5.0` (App Router, React `19.3.1`, TypeScript `^5`, Turbopack)
- **Next.js Config (`next.config.ts`):** `cacheComponents: true`, `partialPrefetching: true`, security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`), Turbopack CSS loader (`@tailwindcss/turbopack`).
- **Styling:** Tailwind CSS `4.3.3` with custom dark copper theme tokens in `src/app/globals.css` (`#090A0C` obsidian, `#151619` panels, `#E87945` copper, `#A84E32` rust, `#F3F0ED` ivory) and print media rules (`.no-print`, `.print-only`).
- **Database:** MongoDB Atlas via Mongoose `^9.13.2` (`src/lib/db.ts` caches connection in `globalThis.__mongooseCache`, `maxPoolSize: 10`, `serverSelectionTimeoutMS: 5000`, `bufferCommands: false`).
- **QR Libraries:** `qr-code-styling ^1.9.2` (client-side Studio canvas/SVG rendering & download) and `qrcode ^1.5.4` (server/test SVG generation).
- **Validation & Auth:** `zod ^4.6.7`, `jose ^6.3.0` (HS256 JWT in HttpOnly cookie).
- **Testing:** Vitest `^3.2.7` + `mongodb-memory-server ^11.4.0`. Baseline verified: **2 test files, 12/12 tests passing**; `npm run typecheck` **0 errors**.

### Directory & Module Map
| Area | File(s) | Responsibility |
| :--- | :--- | :--- |
| **App Pages** | `src/app/page.tsx`, `src/app/admin/page.tsx`, `src/app/admin/login/page.tsx` | QR Studio home (`/?qr=<id>` edit support), Admin Console, Admin Login |
| **Redirect Engine** | `src/app/r/[shortCode]/route.ts` | Public `GET /r/[shortCode]` HTTP 302 redirect + scan tracking + HTML error/paused pages |
| **API Routes** | `src/app/api/auth/{login,logout,me}/route.ts`, `src/app/api/qr/route.ts`, `src/app/api/qr/[id]/route.ts`, `src/app/api/health/route.ts` | Auth session endpoints, QR CRUD, DB health check |
| **Models** | `src/models/QrCode.ts`, `src/models/ScanEvent.ts` | Mongoose schemas for QR codes and scan events |
| **Services & Libs** | `src/lib/qr-service.ts`, `src/lib/auth.ts`, `src/lib/validation.ts`, `src/lib/shortcode.ts`, `src/lib/rate-limit.ts`, `src/lib/env.ts`, `src/lib/db.ts`, `src/lib/error-logger.ts` | Business logic, JWT auth, Zod/SSRF checks, Base58-style short codes, sliding-window rate limiter, canonical URL detection, sanitized error logging |
| **UI Components** | `src/components/Navbar.tsx`, `src/components/QrStudio.tsx`, `src/components/AdminDashboard.tsx`, `src/components/GlobalErrorLogger.tsx` | Navigation, QR Studio (775 lines), Admin Console (550 lines), client error listener |
| **Observability** | `src/instrumentation.ts`, `src/app/error.tsx`, `src/app/global-error.tsx` | Server `onRequestError` hook & React error boundaries |
| **Tooling** | `scripts/verify-env.mjs`, `src/__tests__/qr-engine.test.ts`, `src/__tests__/error-logger.test.ts` | Deployment preflight check & automated tests |

### Key Architectural Observations
1. **No Next.js Middleware / Proxy:** There is currently no `src/middleware.ts` (or Next.js 16 `proxy.ts`). Auth is enforced per route via `getAdminSession()` (RSC) and `requireAdminApi()` (API).
2. **Single-Tenant Owner Model:** `QrCode.ownerId` is a `String` defaulting to `'admin'`. Ownership isolation already exists in `qr-service.ts` (`{ _id, ownerId }` queries), which gives us a clean foundation for multi-tenancy.
3. **In-Memory Rate Limiter:** `src/lib/rate-limit.ts` uses a process-local `Map` (capped at 10,000 keys). On Vercel serverless, state is not shared across cold/parallel instances.
4. **Inline Base64 Logos:** `QrStyleSchema.logoDataUrl` stores base64 data URLs (up to 350,000 chars) directly inside each `QrCode` MongoDB document. At SaaS scale, this bloats documents and list queries.
5. **Coupled Secrets:** `qr-service.ts` uses `ADMIN_SESSION_SECRET` as the salt for `hashIp()` (`'qrazora-scan-salt'` fallback). Rotating the JWT secret would change IP hashes.
6. **Admin Credential Auth Only:** `verifyAdminCredentials` validates against env vars (`ADMIN_USERNAME`, `ADMIN_PASSWORD`) using SHA-256 + `timingSafeEqual`. There is no `User` collection, password hashing (`argon2`/`scrypt`/`bcrypt`), email verification, or OAuth.

---

## 2. Existing Feature Inventory

| Feature | Status | Location | Notes |
| :--- | :--- | :--- | :--- |
| **Dynamic QR Redirect (`/r/[shortCode]`)** | Working | `src/app/r/[shortCode]/route.ts` | Validates shortCode, rate-limits (120/min/IP), checks `active` vs `paused` (503 HTML), re-validates destination URL safety, returns `302` with `no-store` headers |
| **Cryptographic Short Code Generation** | Working | `src/lib/shortcode.ts` | 8-char unambiguous alphabet (58 chars, excludes `0, O, I, l`), rejection sampling via `crypto.randomBytes`, 5 retry attempts on collision |
| **QR CRUD API** | Working | `src/app/api/qr/route.ts`, `src/app/api/qr/[id]/route.ts` | `GET /api/qr`, `POST /api/qr`, `GET /api/qr/[id]`, `PATCH /api/qr/[id]`, `DELETE /api/qr/[id]` (also deletes `ScanEvent`s) |
| **URL Safety / SSRF Protection** | Working | `src/lib/validation.ts` | Allows only `http:`/`https:`, rejects credentials, `localhost`, `127.x`, `10.x`, `172.16-31.x`, `192.168.x`, `169.254.x`, `metadata.google.internal`, IPv6 link/unique-local |
| **Scan Tracking** | Working (Basic) | `src/lib/qr-service.ts` | Atomic `$inc: { scanCount: 1 }` + `lastScannedAt` + `ScanEvent` insert (`userAgent`, `referer`, `ipHash`); failures swallowed so redirects never break |
| **QR Customization Studio** | Working | `src/components/QrStudio.tsx` | Live preview, presets (`copper`, `print`, `ivory`), fg/bg hex colors, size (`128–1024`), margin (`0–40`), dot styles (`square`, `dots`, `rounded`, `classy`, `classy-rounded`), corner styles (`square`, `dot`, `extra-rounded`), ECC (`L/M/Q/H`), logo upload (`<=250KB` PNG/JPEG/WebP/SVG), PNG & SVG download, print-ready visiting card mode, temporary domain warning |
| **Admin Authentication** | Working | `src/lib/auth.ts`, `/admin/login`, `/api/auth/*` | Env-based login with timing-safe comparison, 7-day HS256 JWT cookie (`qrazora_session`), rate-limited (10/min/IP) |
| **Admin Dashboard** | Working | `src/components/AdminDashboard.tsx` | Summary metrics (total, active, paused, total scans), quick create, copy short URL, edit title/destination modal, pause/resume toggle, delete with shortCode confirmation modal, sign out |
| **Centralized Error Logging** | Working | `src/lib/error-logger.ts`, `src/instrumentation.ts` | `[QRAZORA ERROR]` format, secret redaction (MongoDB URIs, Bearer, Cookie, JSON/query secrets), WeakSet deduplication |
| **Health Check & Env Preflight** | Working | `src/app/api/health/route.ts`, `scripts/verify-env.mjs` | DB ping + readiness check; preflight validates env vars & Atlas connectivity |

---

## 3. Missing Functionality Report (Gap Analysis for Multi-User SaaS)

| Area | Current State | Missing for SaaS |
| :--- | :--- | :--- |
| **1. Multi-User Auth** | Single env-based `admin` login | `User` model, email+password signup/login, email verification, password reset, Google/GitHub OAuth, RBAC (`user`, `admin`, `superadmin`), session revocation/refresh, account settings |
| **2. User Dashboard** | `/admin` only; `/` Studio requires admin login to save | Dedicated `/dashboard` workspace for signed-in users, onboarding flow, plan usage meters (QR quota, scan quota), quick stats, billing portal link |
| **3. QR Types & Engine** | Destination URL (`http`/`https`) only | Multi-type QR payloads: URL, vCard, Wi-Fi, Email, Phone, SMS, Plain Text, WhatsApp, Social/Link-in-Bio, UPI/Payment, App Store deep links; Static vs. Dynamic toggle; custom slug/alias (paid tiers); expiration dates & scan limits; password-protected QRs |
| **4. QR Management** | Flat list, no search/filter/pagination | Search, status/type/folder filters, pagination, folders/tags/campaigns, bulk pause/delete/export, duplicate QR, CSV/JSON export |
| **5. Customization Studio** | Good base; saves base64 logo in MongoDB | Frames & CTA labels ("Scan Me"), gradient foregrounds, corner-dot color customization, reusable brand templates, object storage (Vercel Blob / R2 / S3) for logos instead of 350KB MongoDB strings, PDF/EPS print export |
| **6. Analytics** | Total `scanCount`, `lastScannedAt`, raw `ScanEvent` not exposed in UI | Analytics API & charts (`/dashboard/analytics`, `/dashboard/qr/[id]`): time-series (daily/hourly), unique vs. total scans, device/OS/browser breakdown, country/city (via Vercel geo headers `x-vercel-ip-country` / `city`), top referrers, CSV export |
| **7. Subscription & Billing** | None | Plan catalog (`Free`, `Pro`, `Business`), feature & quota enforcement middleware/service, usage tracking, trial/grace-period handling, invoice history |
| **8. Razorpay & Stripe** | None | Dual-gateway billing: Stripe (global USD/EUR cards, Checkout + Customer Portal + Webhooks) & Razorpay (India INR UPI/Cards/Netbanking, Subscriptions/Orders + Signature/Webhook verification), idempotent webhook event log |
| **9. Admin Control Center** | Single-user QR list at `/admin` | Platform-wide superadmin console: user management (suspend, impersonate/inspect, plan override), global QR moderation (flag/disable abusive QRs), revenue & MRR metrics, webhook/error audit logs, system health |
| **10. Security & Hardening** | In-memory rate limit; no CSRF/email verification; no audit log | Distributed rate limiting (Upstash Redis or MongoDB-backed), abuse/phishing URL scanning (Google Safe Browsing / blocklist), DNS-rebinding-safe redirect checks, CSP headers, audit logs, GDPR data retention/TTL for `ScanEvent`, automated backups |

---

## 4. Database Schema Proposal (MongoDB + Mongoose)

All new collections and fields are **additive** and **backward-compatible** with existing `QrCode` and `ScanEvent` documents.

### 4.1 `User` (`users` collection — NEW)
```ts
{
  _id: ObjectId,
  email: string,                  // unique, lowercase, indexed
  name: string,
  passwordHash?: string,          // scrypt/argon2id; optional for OAuth-only users
  role: 'user' | 'admin' | 'superadmin', // default 'user'
  status: 'active' | 'suspended' | 'pending_verification',
  emailVerifiedAt: Date | null,
  avatarUrl?: string,
  authProviders: [{ provider: 'credentials' | 'google' | 'github', providerAccountId: string }],
  planId: 'free' | 'pro' | 'business', // denormalized active plan for fast quota checks
  billingCurrency: 'INR' | 'USD',
  stripeCustomerId?: string,      // sparse unique index
  razorpayCustomerId?: string,    // sparse unique index
  lastLoginAt: Date | null,
  createdAt: Date,
  updatedAt: Date
}
```

### 4.2 `QrCode` (`qrcodes` collection — EXTENDED, Backward-Compatible)
Existing fields remain untouched (`shortCode`, `title`, `destinationUrl`, `status`, `scanCount`, `ownerId`, `style`, `lastScannedAt`, `createdAt`, `updatedAt`).
```ts
{
  // Existing fields preserved:
  shortCode: string,              // unique, immutable, indexed
  title: string,
  destinationUrl: string,         // still required for type='url' or fallback
  status: 'active' | 'paused',    // extend enum: 'active' | 'paused' | 'archived' | 'flagged'
  scanCount: number,
  ownerId: string,                // existing 'admin' string OR String(user._id) for new users
  style: QrStyleSchema,           // add optional: frameStyle, frameText, gradientType, gradientColors, logoAssetUrl
  lastScannedAt: Date | null,

  // New SaaS fields (all optional with safe defaults):
  userId?: ObjectId,              // ref 'User', indexed (null/unset for legacy 'admin' QRs until linked)
  qrMode: 'dynamic' | 'static',   // default 'dynamic'
  qrType: 'url' | 'vcard' | 'wifi' | 'email' | 'phone' | 'sms' | 'text' | 'whatsapp' | 'upi', // default 'url'
  payload: Schema.Types.Mixed,    // structured data for non-URL types (e.g., { ssid, password, encryption })
  customSlug?: string,            // sparse unique index if custom alias feature enabled
  folderId?: ObjectId,            // ref 'Folder', indexed
  tags: [string],
  expiresAt?: Date | null,        // optional auto-expiry
  maxScans?: number | null,       // optional scan cap
  passwordHash?: string | null,   // optional scan-gate password
  moderationStatus: 'clean' | 'flagged' | 'blocked', // default 'clean'
}
```
**Indexes:** `{ ownerId: 1, createdAt: -1 }`, `{ userId: 1, status: 1, createdAt: -1 }`, `{ shortCode: 1 }` (unique).

### 4.3 `ScanEvent` (`scanevents` collection — EXTENDED)
```ts
{
  qrCodeId: ObjectId,             // ref 'QrCode', indexed
  shortCode: string,              // indexed
  ownerId?: string,               // denormalized for fast user-wide analytics queries
  scannedAt: Date,                // indexed (+ optional TTL index by plan retention)
  userAgent: string,
  referer: string,
  ipHash: string,                 // salted SHA-256
  // New parsed & geo fields (populated from headers / lightweight UA parser):
  country?: string,               // from x-vercel-ip-country
  region?: string,                // from x-vercel-ip-country-region
  city?: string,                  // from x-vercel-ip-city
  deviceType?: 'mobile' | 'tablet' | 'desktop' | 'bot' | 'unknown',
  os?: string,
  browser?: string,
  isBot?: boolean,
}
```
**Compound Index:** `{ qrCodeId: 1, scannedAt: -1 }`, `{ ownerId: 1, scannedAt: -1 }`.

### 4.4 `ScanDailyStat` (`scandailystats` collection — NEW, Pre-Aggregated Analytics)
Prevents slow full-collection scans on `ScanEvent` as scan volume grows:
```ts
{
  qrCodeId: ObjectId,
  ownerId: string,
  date: string,                   // 'YYYY-MM-DD'
  totalScans: number,
  uniqueIpHashes: number,         // or HyperLogLog / daily set count
  byCountry: Map<string, number>,
  byDevice: Map<string, number>,
}
```
**Unique Index:** `{ qrCodeId: 1, date: 1 }`.

### 4.5 `Folder` (`folders` collection — NEW)
`{ _id, userId (ref User), name, color, createdAt, updatedAt }`

### 4.6 `Subscription` (`subscriptions` collection — NEW)
```ts
{
  _id: ObjectId,
  userId: ObjectId,               // ref 'User', indexed
  planId: 'free' | 'pro' | 'business',
  provider: 'stripe' | 'razorpay' | 'manual',
  providerSubscriptionId: string, // unique per provider
  providerCustomerId: string,
  status: 'active' | 'trialing' | 'past_due' | 'canceled' | 'incomplete',
  currency: 'USD' | 'INR',
  currentPeriodStart: Date,
  currentPeriodEnd: Date,
  cancelAtPeriodEnd: boolean,
  createdAt: Date,
  updatedAt: Date
}
```

### 4.7 `PaymentTransaction` & `WebhookEvent` (`paymenttransactions`, `webhookevents` — NEW)
- `PaymentTransaction`: `{ userId, subscriptionId, provider, providerPaymentId, amountMinor, currency, status, invoiceUrl, createdAt }`
- `WebhookEvent`: `{ provider: 'stripe' | 'razorpay', eventId: string (unique), eventType: string, processedAt: Date, status: 'processed' | 'failed', error?: string }` — guarantees **webhook idempotency**.

### 4.8 `VerificationToken` & `AuditLog` (NEW)
- `VerificationToken`: `{ identifier, tokenHash, type: 'email_verify' | 'password_reset', expiresAt (TTL index) }`
- `AuditLog`: `{ actorId, actorRole, action, targetType, targetId, metadata, ipHash, createdAt }`

---

## 5. Proposed SaaS Architecture

### 5.1 Route & Surface Separation
- **Public Marketing & Studio (`/`)**:
  - Preserves public QR Studio preview & static QR generation for guests.
  - Signed-in users can save directly to their account; guests see "Sign up / Sign in to save Dynamic QR" (while `/admin/login` continues to work for legacy admin).
- **Auth Routes (`/login`, `/signup`, `/forgot-password`, `/verify-email`, `/admin/login`)**:
  - Unified user auth + preserved `/admin/login` for env-based superadmin access.
- **User SaaS Workspace (`/dashboard/*`)**:
  - `/dashboard` — Overview, usage quotas, recent QRs, quick create.
  - `/dashboard/qr` — Searchable/filterable QR manager with folders & bulk actions.
  - `/dashboard/qr/[id]` — Individual QR detail, destination editor, style link, per-QR analytics.
  - `/dashboard/studio` — Full QR Customization Studio (with templates, frames, all QR types).
  - `/dashboard/analytics` — Cross-QR analytics dashboard & CSV export.
  - `/dashboard/billing` — Plan comparison, Razorpay (INR) & Stripe (USD) checkout, customer portal, invoices.
  - `/dashboard/settings` — Profile, password, API keys (future), connected OAuth.
- **Admin Control Center (`/admin/*`)**:
  - Preserves existing admin QR management at `/admin` and expands with tabs/subroutes (`/admin/users`, `/admin/moderation`, `/admin/billing`, `/admin/system`) gated by `role === 'admin' || role === 'superadmin'`.
- **High-Speed Redirect Engine (`/r/[shortCode]`)**:
  - Isolated, minimal DB projection (`_id`, `destinationUrl`, `status`, `qrType`, `payload`, `expiresAt`, `maxScans`, `scanCount`, `passwordHash`, `moderationStatus`).
  - Zero auth overhead, `Cache-Control: no-store`, non-blocking analytics write.

### 5.2 Session & Auth Coexistence Strategy
- Extend `SessionPayload` in `src/lib/auth.ts`:
  ```ts
  export interface AppSession {
    userId: string;       // MongoDB User._id or 'admin' for legacy env admin
    ownerId: string;      // 'admin' for legacy admin, or String(user._id) for SaaS users
    email?: string;
    username: string;
    role: 'user' | 'admin' | 'superadmin';
    planId: 'free' | 'pro' | 'business';
  }
  ```
- **Backward Compatibility:** `verifySessionToken` treats legacy tokens lacking `role`/`planId` (only `username` + `ownerId: 'admin'`) as `{ role: 'superadmin', planId: 'business', userId: 'admin' }`. Existing admin sessions remain valid without forcing logout.
- **Edge/Proxy Guard (`src/proxy.ts` or `src/middleware.ts`):** Lightweight JWT verification using `jose` (Edge-compatible) to protect `/dashboard/*` and `/admin/*` before page render, while keeping `/r/*` and `/api/webhooks/*` completely public.

### 5.3 Plan & Quota Architecture
| Capability | Free | Pro | Business |
| :--- | :--- | :--- | :--- |
| Dynamic QR Codes | 5 | 100 | Unlimited (or 2,500) |
| Monthly Tracked Scans | 1,000 | 50,000 | 500,000 |
| QR Types | URL, Text, Wi-Fi | All Types | All Types + Bulk |
| Customization | Colors, Dots, Logo | + Frames, Gradients, Templates | + White-label / SVG/PDF |
| Analytics Retention | 14 days | 1 year | 3 years + CSV Export |
| Expiration / Scan Limit / Password | No | Yes | Yes |

Enforced centrally in `src/lib/entitlements.ts` before `POST /api/qr` and feature mutations.

---

## 6. API Endpoint Plan

### Authentication & Account
- `POST /api/auth/register` — Create user account, hash password (`scrypt`), issue verification token.
- `POST /api/auth/login` — **Preserved** for admin env login; extended to check `User` collection if not env admin (or separate `POST /api/auth/user-login` + unified handler so `/admin/login` never breaks).
- `POST /api/auth/logout` — **Preserved** (`clearSessionCookie`).
- `GET /api/auth/me` — **Preserved** (returns `AppSession`).
- `POST /api/auth/verify-email` — Verify email token.
- `POST /api/auth/forgot-password` & `POST /api/auth/reset-password` — Password recovery flow.
- `GET /api/auth/oauth/[provider]` & `/callback` — Google / GitHub OAuth (optional Phase 1b).
- `PATCH /api/account` — Update profile, currency preference, password.

### QR Management & Studio
- `GET /api/qr` — **Preserved** + optional query params (`?q=`, `?status=`, `?type=`, `?folderId=`, `?page=`, `?limit=`).
- `POST /api/qr` — **Preserved** + quota check, `qrType`, `qrMode`, `payload`, `expiresAt`, `maxScans`.
- `GET /api/qr/[id]`, `PATCH /api/qr/[id]`, `DELETE /api/qr/[id]` — **Preserved** with ownership/role checks.
- `POST /api/qr/[id]/duplicate` — Clone QR style & type with a new `shortCode`.
- `POST /api/qr/bulk` — Bulk pause, resume, move folder, or delete.
- `POST /api/qr/upload-logo` — Upload logo to object storage (Vercel Blob / S3 / R2) and return CDN URL (with fallback validation).
- `GET /api/folders` & `POST /api/folders` & `DELETE /api/folders/[id]` — Folder organization.

### Analytics
- `GET /api/analytics/overview` — User-level totals, 30-day trend, top QRs.
- `GET /api/analytics/qr/[id]` — Time-series, top countries, devices, OS, browsers, referrers (filtered by date range).
- `GET /api/analytics/qr/[id]/export` — Streaming CSV export of scan events.

### Billing (Stripe & Razorpay)
- `GET /api/billing/plans` — Public plan matrix with USD & INR pricing.
- `GET /api/billing/status` — Current subscription, usage vs. quota, recent invoices.
- `POST /api/billing/stripe/checkout` — Create Stripe Checkout session.
- `POST /api/billing/stripe/portal` — Create Stripe Customer Portal session.
- `POST /api/billing/razorpay/subscription` — Create Razorpay Subscription / Order.
- `POST /api/billing/razorpay/verify` — Verify Razorpay Checkout payment signature (`HMAC-SHA256`).
- `POST /api/webhooks/stripe` — Raw-body `stripe-signature` verification + idempotent `WebhookEvent` processing.
- `POST /api/webhooks/razorpay` — Raw-body `x-razorpay-signature` verification + idempotent `WebhookEvent` processing.

### Admin Control Center (Superadmin / Admin Only)
- `GET /api/admin/overview` — Platform KPIs (users, active QRs, 24h scans, MRR).
- `GET /api/admin/users` & `PATCH /api/admin/users/[id]` — Search users, suspend/activate, override plan.
- `GET /api/admin/qrs` & `PATCH /api/admin/qrs/[id]/moderate` — Flag/block abusive QRs.
- `GET /api/admin/audit-logs` — View security & billing audit trail.

---

## 7. Database Migration Strategy

Because all existing records live in `QrCode` (with `ownerId: 'admin'`) and `ScanEvent`:
1. **Zero-Downtime Additive Schema:** Deploy Mongoose schema updates where all new fields (`userId`, `qrType`, `qrMode`, `payload`, `moderationStatus`, geo/device fields) are optional or have schema defaults. Existing documents remain 100% readable without an immediate backfill.
2. **Idempotent Migration Script (`scripts/migrate-saas-v1.mjs`):**
   - Step A: Ensure a `User` record exists for the primary admin (`email: ADMIN_EMAIL` or `admin@qrazora.local`, `role: 'superadmin'`, `planId: 'business'`).
   - Step B: Backfill `ownerId: 'admin'` `QrCode` documents with `qrType: 'url'`, `qrMode: 'dynamic'`, `moderationStatus: 'clean'`, and optionally link `userId` while **keeping `ownerId: 'admin'`** so legacy admin queries and `/admin` continue to match.
   - Step C: Create new compound indexes (`{ qrCodeId: 1, scannedAt: -1 }`, `{ ownerId: 1, createdAt: -1 }`) with `{ background: true }`.
   - Step D: Run initial `ScanDailyStat` aggregation for historical `ScanEvent` records.
3. **Dry-Run & Rollback:** Script supports `--dry-run` flag, logs counts only (never secrets/URIs), and is tested first against `mongodb-memory-server` and a staging Atlas cluster — **never** against production during development.

---

## 8. Security Review & Production Hardening Plan

| Risk / Gap | Severity | Mitigation Plan |
| :--- | :--- | :--- |
| **In-memory rate limiter resets / per-instance on Vercel** | High | Replace/augment `src/lib/rate-limit.ts` with Upstash Redis (`@upstash/ratelimit`) with graceful in-memory fallback in local dev/tests |
| **IP hash salt coupled to `ADMIN_SESSION_SECRET`** | Medium | Introduce dedicated `IP_HASH_SALT` env var (fallback to `ADMIN_SESSION_SECRET` only if unset) |
| **Abuse / Phishing QR Destinations** | High | Add URL reputation check (blocklist + optional Google Safe Browsing API on `POST/PATCH /api/qr`), DNS-rebinding check, and `/admin` moderation takedown (`moderationStatus: 'blocked'`) |
| **Webhook Spoofing / Replay** | Critical | Verify raw request body signatures (`stripe.webhooks.constructEvent`, Razorpay HMAC-SHA256), reject stale timestamps, and record `eventId` in `WebhookEvent` unique index for idempotency |
| **Base64 Logo Bloat in MongoDB** | Medium | Migrate new logo uploads to object storage (Vercel Blob / R2) and enforce strict MIME + magic-byte validation (sanitize SVG uploads to strip `<script>` / `onload` XSS!) |
| **SVG XSS via Logo Upload** | High | Currently `qrStyleFieldsSchema` allows `image/svg+xml` base64; sanitize SVGs on server (or rasterize/disallow embedded scripts) |
| **Missing CSP & Auth Brute-Force Protection** | Medium | Add Content-Security-Policy header in `next.config.ts`, account lockout / progressive delay after failed logins, and CSRF origin checks on mutating API routes |
| **Unbounded `ScanEvent` Growth** | Medium | Pre-aggregate into `ScanDailyStat` and enforce plan-based TTL/archival policy |

---

## 9. Phased Implementation Roadmap

Each phase ends with `npm test`, `npm run typecheck`, `npm run build`, and a manual verification checkpoint before moving to the next phase.

### Phase 1: Multi-User Foundation & Auth Coexistence ✅ (Completed 2026-12-14)
- Added `User`, `VerificationToken`, `AuditLog` Mongoose models with TTL & compound indexes.
- Upgraded `src/lib/auth.ts` with `AppSession` (`userId`, `ownerId`, `role`, `planId`, `tokenVersion`), `bcryptjs` password hashing, and backward-compatible JWT verification.
- Built `src/lib/email.ts` provider abstraction, `src/lib/audit.ts`, `/signup`, `/login`, `/forgot-password`, `/reset-password`, `/verify-email`, `/dashboard`, and `/api/auth/{register,signin,verify-email,resend-verification,forgot-password,reset-password}`.
- Preserved `/admin/login`, env-based admin login, and `/r/[shortCode]` 100%; verified with 18/18 Vitest tests, `tsc --noEmit`, and `next build`.

### Phase 2: User Dashboard & Enhanced QR Management ✅ (Completed 2026-12-14)
- Added `Folder` model (`src/models/Folder.ts`), `qrType` & `folderId` fields + compound indexes on `QrCode`, and `src/lib/entitlements.ts` plan quotas.
- Built server-side search, status/type/folder filtering, pagination, duplicate, and bulk operations (`src/lib/qr-service.ts`, `src/lib/folder-service.ts`).
- Built `DashboardShell` with responsive sidebar/mobile drawer, Grid/List QR library, Folder manager, Bulk action bar, and `/dashboard/settings`.
- Verified with 22/22 Vitest tests (`dashboard-phase2.test.ts`), `tsc --noEmit`, and `next build`.

### Phase 3: Multi-Type QR Engine & Studio Upgrades ✅ (Completed 2026-12-14)
- Extended `QrCode` schema & `validation.ts` for `url`, `vcard`, `wifi`, `email`, `phone`, `sms`, `text`, `whatsapp`, `upi`, `multilink`, `qrMode` (`dynamic` | `static`), `expiresAt`, `maxScans`, and `passwordHash`.
- Updated `/r/[shortCode]` (`GET` & `POST`) for expiration (`410`), scan-cap (`410`), password-protected QRs, `.vcf` download, and multi-link landing pages while preserving `302` fast path for URLs.
- Added `LogoAsset` storage, magic-byte validation, SVG sanitization (`src/lib/svg-sanitizer.ts`), gradients, frames, and CTA labels in `QrStudio.tsx`.
- Verified with 27/27 Vitest tests (`qr-phase3.test.ts`), `tsc --noEmit`, and `next build`.

### Phase 4: Analytics Engine & Reporting ✅ (Completed 2026-12-14)
- Extended `ScanEvent` with Vercel geo headers, UA parsing (`deviceType`, `os`, `browser`), `referrerHost`, `ownerId`, and `scanId`; added `ScanDailyStat` model with idempotent `rebuildDailyStatForDate()`.
- Built `/api/analytics/{overview,timeline,devices,locations,referrers,qr/[id],export}` with strict `ownerId` isolation, plan retention clamping, and CSV export gating, plus `/api/admin/analytics`.
- Built `/dashboard/analytics` and `/dashboard/qr/[id]` UI with date presets (`7d`, `30d`, `90d`, `custom`), interactive timeline, breakdowns, and paginated scan history.
- Verified with 29/29 Vitest tests (`analytics-phase4.test.ts`), `tsc --noEmit`, and `next build`.

### Phase 5: Subscriptions, Stripe & Razorpay Billing ✅ (Completed 2026-12-14)
- Added `Subscription`, `PaymentTransaction`, and `WebhookEvent` (unique `{ provider, eventId }`) models and 4-tier `Free`/`Starter`/`Pro`/`Business` entitlements with monthly scan quotas.
- Built Stripe (USD) & Razorpay (INR) provider abstractions with cryptographic signature verification, server-side amount/currency validation, failed-payment handling, and idempotent webhook processing.
- Built `/pricing`, `/dashboard/billing`, `/api/billing/*`, `/api/webhooks/{stripe,razorpay}`, and `/api/admin/billing`.
- Verified with 33/33 Vitest tests (`billing-phase5.test.ts` including Phase 5 security remediation), `tsc --noEmit`, and `next build`.

### Phase 6: Admin Control Center & Security Hardening ✅ (Completed 2026-12-15)
- Added `PlatformSetting` model & audited settings API/UI, `AdminShell` & 9 `/admin/*` routes (`/admin`, `users`, `users/[id]`, `qrs`, `subscriptions`, `payments`, `analytics`, `settings`, `audit-logs`).
- Enforced admin self-protection & last-admin guard, sanitized QR moderation, CSRF `verifySameOrigin()` checks, CSP + HSTS headers, Upstash Redis REST distributed rate limiting (with in-memory dev/test fallback), and redirect-preserving scan quota policy.
- Verified with 40/40 Vitest tests (`admin-phase6.test.ts` + `hardening-final.test.ts`), `tsc --noEmit`, and `next build` (62/62 routes).

### Phase 6b: Secure One-Time Admin Setup & Email/Password Admin Auth ✅ (Completed 2026-12-16)
- Added `AdminSetupState` singleton model, `src/lib/admin-setup.ts`, `scripts/generate-admin-setup-token.mjs` (`npm run admin:setup-token`), `GET /api/admin/setup/status`, `POST /api/admin/setup`, and `/admin/setup` UI.
- Migrated `POST /api/auth/login` and `/admin/login` to DB `User` email/password authentication while preserving backward-compatible legacy env-admin login during migration (`ADMIN_LEGACY_LOGIN_ENABLED !== 'false'`), and added Administrator Password Change in `/admin/settings`.
- Verified with 49/49 Vitest tests (`admin-setup.test.ts`), `tsc --noEmit`, and `next build` (65/65 routes).

---

## 10. Testing Strategy

1. **Unit & Schema Tests (Vitest):**
   - Zod schemas for all new QR types (`vcard`, `wifi`, `upi`, etc.), SSRF & SVG sanitization, `entitlements.ts` quota math, `scrypt` password hashing, and backward-compatible JWT parsing.
2. **Database Integration Tests (`mongodb-memory-server`):**
   - Multi-tenant ownership isolation (`userA` cannot read/edit/delete `userB` or `admin` QRs).
   - Redirect engine edge cases: `active`, `paused`, `expired`, `maxScans` reached, `moderationStatus: 'blocked'`, and `ScanDailyStat` atomic increments.
   - Migration script idempotency test (`migrate-saas-v1.mjs` run twice produces identical state).
3. **Billing & Webhook Tests (Mocked Providers):**
   - Stripe & Razorpay signature verification (valid, tampered, replay/duplicate `eventId` idempotency).
   - Subscription lifecycle transitions (`active` -> `past_due` -> `canceled` -> downgrade to `free`).
4. **API Route & Auth Guard Tests:**
   - Unauthenticated `401`, cross-tenant `404`, non-admin `/api/admin/*` `403`, quota exceeded `402/403`.
5. **Verification Gates (Every Phase):**
   - `npm test` (all Vitest suites pass)
   - `npm run typecheck` (`tsc --noEmit` 0 errors)
   - `npm run lint` (ESLint clean)
   - `npm run build` (Next.js 16 production build succeeds)
