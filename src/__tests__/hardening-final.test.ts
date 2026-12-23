import { createHmac } from 'crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';
import * as nextHeaders from 'next/headers';
import * as dbModule from '@/lib/db';
import { SESSION_COOKIE_NAME } from '@/lib/auth';
import { setEmailProviderForTests, type EmailProvider } from '@/lib/email';
import {
  checkDistributedRateLimit,
  resetRateLimiterForTests,
} from '@/lib/rate-limit';
import {
  getPlatformSettingsSafe,
  resetPlatformSettingsCacheForTests,
} from '@/lib/platform-settings';
import { User } from '@/models/User';
import { VerificationToken } from '@/models/VerificationToken';
import { QrCode } from '@/models/QrCode';
import { ScanEvent } from '@/models/ScanEvent';
import { ScanDailyStat } from '@/models/ScanDailyStat';
import { PlatformSetting } from '@/models/PlatformSetting';
import { CheckoutOrder } from '@/models/CheckoutOrder';
import { LogoAsset } from '@/models/LogoAsset';

import { POST as registerPost } from '@/app/api/auth/register/route';
import { POST as verifyEmailPost } from '@/app/api/auth/verify-email/route';
import { POST as signinPost } from '@/app/api/auth/signin/route';
import { POST as adminLoginPost } from '@/app/api/auth/login/route';
import { PATCH as accountPatch } from '@/app/api/account/route';
import { POST as qrCreatePost } from '@/app/api/qr/route';
import { PATCH as qrPatch } from '@/app/api/qr/[id]/route';
import { POST as qrBulkPost } from '@/app/api/qr/bulk/route';
import { POST as uploadLogoPost } from '@/app/api/qr/upload-logo/route';
import { POST as folderPost } from '@/app/api/folders/route';
import { POST as checkoutPost } from '@/app/api/billing/checkout/route';
import { POST as rzpVerifyPost } from '@/app/api/billing/razorpay/verify/route';
import { POST as cancelPost } from '@/app/api/billing/cancel/route';
import { PATCH as adminSettingsPatch } from '@/app/api/admin/settings/route';
import { GET as healthGet } from '@/app/api/health/route';
import { GET as redirectGet } from '@/app/r/[shortCode]/route';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
}));

function makeReq(
  url: string,
  method = 'GET',
  body?: unknown,
  headers?: Record<string, string>
) {
  return new NextRequest(url, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function mockCookie(value: string | undefined) {
  vi.mocked(nextHeaders.cookies).mockResolvedValue({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && value ? { name, value } : undefined,
  } as unknown as Awaited<ReturnType<typeof nextHeaders.cookies>>);
}

describe('Qrazora Final Production Hardening', () => {
  let mongoServer: MongoMemoryServer;
  let capturedVerifyUrl = '';

  const testEmailProvider: EmailProvider = {
    name: 'test-capture',
    async sendVerificationEmail(payload) {
      capturedVerifyUrl = payload.verificationUrl;
      return { sent: true, provider: 'test-capture' };
    },
    async sendPasswordResetEmail() {
      return { sent: true, provider: 'test-capture' };
    },
  };

  async function registerAndVerifyUser(name: string, email: string) {
    const res = await registerPost(
      makeReq('http://localhost:3000/api/auth/register', 'POST', {
        name,
        email,
        password: 'Password123',
      })
    );
    const cookie = res.cookies.get(SESSION_COOKIE_NAME)?.value!;
    const token = new URL(capturedVerifyUrl).searchParams.get('token')!;
    await verifyEmailPost(
      makeReq('http://localhost:3000/api/auth/verify-email', 'POST', { token })
    );
    return cookie;
  }

  beforeAll(async () => {
    process.env.ADMIN_USERNAME = 'admin';
    process.env.ADMIN_PASSWORD = 'super-secret-admin-password';
    process.env.ADMIN_SESSION_SECRET = '0123456789abcdef0123456789abcdef';
    process.env.NEXT_PUBLIC_APP_URL = 'https://qrazora.rohitkumarjaiswal.in';
    process.env.RAZORPAY_KEY_ID = 'rzp_test_key_123';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret_123456';

    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  });

  afterAll(async () => {
    setEmailProviderForTests(null);
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    resetRateLimiterForTests();
    resetPlatformSettingsCacheForTests();
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    capturedVerifyUrl = '';
    setEmailProviderForTests(testEmailProvider);
    vi.spyOn(dbModule, 'connectToDatabase').mockResolvedValue(mongoose);

    await Promise.all([
      User.deleteMany({}),
      VerificationToken.deleteMany({}),
      QrCode.deleteMany({}),
      ScanEvent.deleteMany({}),
      ScanDailyStat.deleteMany({}),
      PlatformSetting.deleteMany({}),
      CheckoutOrder.deleteMany({}),
      LogoAsset.deleteMany({}),
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses Upstash Redis pipeline when configured and falls back safely on Redis error', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.upstash.example';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'upstash_test_token';

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ result: 1 }, { result: 1 }]), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ result: 3 }, { result: 1 }]), { status: 200 })
      )
      .mockRejectedValueOnce(new Error('Redis timeout'));

    const r1 = await checkDistributedRateLimit('upstash-key', 2, 60_000);
    expect(r1.allowed).toBe(true);
    expect(r1.backend).toBe('upstash');

    const r2 = await checkDistributedRateLimit('upstash-key', 2, 60_000);
    expect(r2.allowed).toBe(false);
    expect(r2.backend).toBe('upstash');

    // On Redis error, falls back to in-memory without throwing
    const r3 = await checkDistributedRateLimit('upstash-key', 2, 60_000);
    expect(r3.allowed).toBe(true);
    expect(r3.backend).toBe('memory');
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('enforces CSRF same-origin protection across all remaining mutation routes', async () => {
    const evilHeaders = { host: 'localhost:3000', origin: 'https://evil.example' };
    const idCtx = { params: Promise.resolve({ id: new mongoose.Types.ObjectId().toString() }) };

    const results = await Promise.all([
      signinPost(makeReq('http://localhost:3000/api/auth/signin', 'POST', {}, evilHeaders)),
      accountPatch(makeReq('http://localhost:3000/api/account', 'PATCH', {}, evilHeaders)),
      qrPatch(makeReq('http://localhost:3000/api/qr/123', 'PATCH', {}, evilHeaders), idCtx),
      qrBulkPost(makeReq('http://localhost:3000/api/qr/bulk', 'POST', {}, evilHeaders)),
      folderPost(makeReq('http://localhost:3000/api/folders', 'POST', {}, evilHeaders)),
      checkoutPost(makeReq('http://localhost:3000/api/billing/checkout', 'POST', {}, evilHeaders)),
      rzpVerifyPost(makeReq('http://localhost:3000/api/billing/razorpay/verify', 'POST', {}, evilHeaders)),
      cancelPost(makeReq('http://localhost:3000/api/billing/cancel', 'POST', {}, evilHeaders)),
    ]);

    for (const res of results) {
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe('CSRF_ORIGIN_MISMATCH');
    }
  });

  it('executes Razorpay checkout order creation -> CheckoutOrder binding -> verification flow', async () => {
    const cookie = await registerAndVerifyUser('RzpBuyer', 'rzpbuyer@example.com');
    mockCookie(cookie);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ id: 'order_rzp_flow_1', amount: 49900, currency: 'INR' }),
        { status: 200 }
      )
    );

    const checkoutRes = await checkoutPost(
      makeReq('http://localhost:3000/api/billing/checkout', 'POST', {
        planId: 'pro',
        billingInterval: 'monthly',
        provider: 'razorpay',
      })
    );
    expect(checkoutRes.status).toBe(200);
    const checkoutData = await checkoutRes.json();
    expect(checkoutData.orderId).toBe('order_rzp_flow_1');

    const storedOrder = await CheckoutOrder.findOne({ orderId: 'order_rzp_flow_1' }).lean();
    expect(storedOrder?.planId).toBe('pro');
    expect(storedOrder?.status).toBe('pending');

    const sig = createHmac('sha256', 'rzp_test_secret_123456')
      .update('order_rzp_flow_1|pay_rzp_flow_1')
      .digest('hex');

    const verifyRes = await rzpVerifyPost(
      makeReq('http://localhost:3000/api/billing/razorpay/verify', 'POST', {
        orderId: 'order_rzp_flow_1',
        paymentId: 'pay_rzp_flow_1',
        signature: sig,
      })
    );
    expect(verifyRes.status).toBe(200);
    expect((await User.findOne({ email: 'rzpbuyer@example.com' }).lean())?.planId).toBe('pro');
  });

  it('enforces configurable monthly scan quota, logo upload limit, and maintenance mode settings', async () => {
    const userCookie = await registerAndVerifyUser('SettingsUser', 'settingsuser@example.com');
    const adminLogin = await adminLoginPost(
      makeReq('http://localhost:3000/api/auth/login', 'POST', {
        username: 'admin',
        password: 'super-secret-admin-password',
      })
    );
    const adminCookie = adminLogin.cookies.get(SESSION_COOKIE_NAME)?.value!;

    // Admin sets maintenanceMode=true, freePlanMaxMonthlyScans=100 (min 100), maxLogoSizeKb=10
    mockCookie(adminCookie);
    const setRes = await adminSettingsPatch(
      makeReq('http://localhost:3000/api/admin/settings', 'PATCH', {
        maintenanceMode: true,
        announcementBanner: 'Planned upgrade tonight',
        freePlanMaxMonthlyScans: 100,
        maxLogoSizeKb: 10,
      })
    );
    expect(setRes.status).toBe(200);

    const safeSettings = await getPlatformSettingsSafe();
    expect(safeSettings.maintenanceMode).toBe(true);
    expect(safeSettings.announcementBanner).toBe('Planned upgrade tonight');
    expect(safeSettings.freePlanMaxMonthlyScans).toBe(100);
    expect(safeSettings.maxLogoSizeKb).toBe(10);

    // Health endpoint remains 200 during maintenance mode
    expect((await healthGet()).status).toBe(200);

    // Configurable logo upload limit: 15KB PNG rejected, 1KB PNG accepted
    mockCookie(userCookie);
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const bigPng = Buffer.concat([pngHeader, Buffer.alloc(15 * 1024)]);
    const bigFd = new FormData();
    bigFd.append('file', new File([bigPng], 'big.png', { type: 'image/png' }));
    const bigUpload = await uploadLogoPost(
      new NextRequest('http://localhost:3000/api/qr/upload-logo', {
        method: 'POST',
        body: bigFd,
      })
    );
    expect(bigUpload.status).toBe(400);

    const smallPng = Buffer.concat([pngHeader, Buffer.alloc(512)]);
    const smallFd = new FormData();
    smallFd.append('file', new File([smallPng], 'small.png', { type: 'image/png' }));
    const smallUpload = await uploadLogoPost(
      new NextRequest('http://localhost:3000/api/qr/upload-logo', {
        method: 'POST',
        body: smallFd,
      })
    );
    expect(smallUpload.status).toBe(201);

    // Configurable monthly scan quota: 100 scans reached -> redirect still returns 302, analytics paused
    const qrRes = await qrCreatePost(
      makeReq('http://localhost:3000/api/qr', 'POST', {
        title: 'Configured Quota QR',
        destinationUrl: 'https://qrazora.rohitkumarjaiswal.in/ok',
      })
    );
    const qr = (await qrRes.json()).item;
    const ownerDoc = await User.findOne({ email: 'settingsuser@example.com' }).lean();
    await ScanDailyStat.create({
      qrCodeId: qr.id,
      ownerId: String(ownerDoc!._id),
      date: new Date().toISOString().slice(0, 10),
      totalScans: 100,
      uniqueVisitors: 50,
    });

    const redirRes = await redirectGet(
      makeReq(`http://localhost:3000/r/${qr.shortCode}`),
      { params: Promise.resolve({ shortCode: qr.shortCode }) }
    );
    expect(redirRes.status).toBe(302);
    expect(await ScanEvent.countDocuments({ qrCodeId: qr.id })).toBe(0);
  });

  it('caches platform settings without calling Date.now() and invalidates cache on update', async () => {
    const {
      resetPlatformSettingsCacheForTests,
      updatePlatformSettings,
    } = await import('@/lib/platform-settings');
    resetPlatformSettingsCacheForTests();

    const dateNowSpy = vi.spyOn(Date, 'now');
    const first = await getPlatformSettingsSafe();
    const second = await getPlatformSettingsSafe();
    expect(dateNowSpy).not.toHaveBeenCalled();
    expect(first.freePlanMaxQrs).toBe(second.freePlanMaxQrs);

    await updatePlatformSettings('admin', { announcementBanner: 'Updated Banner Test' });
    dateNowSpy.mockClear();
    const afterUpdate = await getPlatformSettingsSafe();
    expect(afterUpdate.announcementBanner).toBe('Updated Banner Test');
    expect(dateNowSpy).not.toHaveBeenCalled();

    dateNowSpy.mockRestore();
  });

  it('invokes distributed rate limiting across analytics, admin, and logo routes while preserving auth, isolation, and security headers', async () => {
    const rateLimitModule = await import('@/lib/rate-limit');
    const { GET: analyticsOverviewGet } = await import('@/app/api/analytics/overview/route');
    const { GET: adminOverviewGet } = await import('@/app/api/admin/overview/route');
    const { GET: logoAssetGet } = await import('@/app/api/assets/logo/[id]/route');

    const userCookie = await registerAndVerifyUser('RlUser', 'rluser@example.com');
    mockCookie(userCookie);

    // Upload a logo and verify public logo security headers
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fd = new FormData();
    fd.append('file', new File([Buffer.concat([pngHeader, Buffer.alloc(128)])], 'logo.png', { type: 'image/png' }));
    const uploadRes = await uploadLogoPost(
      new NextRequest('http://localhost:3000/api/qr/upload-logo', {
        method: 'POST',
        body: fd,
      })
    );
    expect(uploadRes.status).toBe(201);
    const { logoUrl } = await uploadRes.json();
    const logoId = String(logoUrl).split('/').pop()!;

    const rlSpy = vi.spyOn(rateLimitModule, 'checkDistributedRateLimit');

    // Authenticated customer analytics works and invokes distributed limiter
    const analyticsOk = await analyticsOverviewGet(
      makeReq('http://localhost:3000/api/analytics/overview')
    );
    expect(analyticsOk.status).toBe(200);
    expect(rlSpy).toHaveBeenCalledWith(expect.stringContaining('api:analytics:overview:'), 60, 60_000);

    // Non-admin still denied 403 on admin overview even when rate-limit allows
    const adminDenied = await adminOverviewGet(
      makeReq('http://localhost:3000/api/admin/overview')
    );
    expect(adminDenied.status).toBe(403);
    expect(rlSpy).toHaveBeenCalledWith(expect.stringContaining('api:admin:overview:'), 60, 60_000);

    // Public logo asset preserves security headers and invokes distributed limiter
    const logoOk = await logoAssetGet(
      makeReq(`http://localhost:3000/api/assets/logo/${logoId}`),
      { params: Promise.resolve({ id: logoId }) }
    );
    expect(logoOk.status).toBe(200);
    expect(logoOk.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(logoOk.headers.get('Content-Security-Policy')).toBe("default-src 'none'; sandbox");
    expect(rlSpy).toHaveBeenCalledWith(expect.stringContaining('api:assets:logo:'), 120, 60_000);

    // Rate-limit rejection returns 429 on analytics, admin, and logo routes
    rlSpy.mockResolvedValue({ allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backend: 'upstash' });
    expect((await analyticsOverviewGet(makeReq('http://localhost:3000/api/analytics/overview'))).status).toBe(429);
    expect((await adminOverviewGet(makeReq('http://localhost:3000/api/admin/overview'))).status).toBe(429);
    expect(
      (await logoAssetGet(makeReq(`http://localhost:3000/api/assets/logo/${logoId}`), { params: Promise.resolve({ id: logoId }) })).status
    ).toBe(429);

    rlSpy.mockRestore();
  });
});
