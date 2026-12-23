import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';
import * as nextHeaders from 'next/headers';
import * as dbModule from '@/lib/db';
import { SESSION_COOKIE_NAME } from '@/lib/auth';
import { setEmailProviderForTests, type EmailProvider } from '@/lib/email';
import { resetRateLimiterForTests } from '@/lib/rate-limit';
import { rebuildDailyStatForDate, parseAnalyticsDateRange } from '@/lib/analytics-service';
import { toUtcDateKey } from '@/lib/analytics-parser';
import { User } from '@/models/User';
import { VerificationToken } from '@/models/VerificationToken';
import { QrCode } from '@/models/QrCode';
import { ScanEvent } from '@/models/ScanEvent';
import { ScanDailyStat } from '@/models/ScanDailyStat';

import { POST as registerPost } from '@/app/api/auth/register/route';
import { POST as verifyEmailPost } from '@/app/api/auth/verify-email/route';
import { POST as adminLoginPost } from '@/app/api/auth/login/route';
import { POST as qrCreatePost } from '@/app/api/qr/route';
import { GET as redirectGet } from '@/app/r/[shortCode]/route';
import { GET as overviewGet } from '@/app/api/analytics/overview/route';
import { GET as timelineGet } from '@/app/api/analytics/timeline/route';
import { GET as devicesGet } from '@/app/api/analytics/devices/route';
import { GET as locationsGet } from '@/app/api/analytics/locations/route';
import { GET as referrersGet } from '@/app/api/analytics/referrers/route';
import { GET as qrDetailGet } from '@/app/api/analytics/qr/[id]/route';
import { GET as exportGet } from '@/app/api/analytics/export/route';
import { GET as adminAnalyticsGet } from '@/app/api/admin/analytics/route';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
}));

function makeReq(url: string, method = 'GET', body?: unknown, headers?: Record<string, string>) {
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

describe('Qrazora Phase 4: Analytics Engine, Privacy & Reporting', () => {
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
    const cookie = res.cookies.get(SESSION_COOKIE_NAME)?.value;
    const token = new URL(capturedVerifyUrl).searchParams.get('token')!;
    await verifyEmailPost(
      makeReq('http://localhost:3000/api/auth/verify-email', 'POST', { token })
    );
    return cookie!;
  }

  beforeAll(async () => {
    process.env.ADMIN_USERNAME = 'admin';
    process.env.ADMIN_PASSWORD = 'super-secret-admin-password';
    process.env.ADMIN_SESSION_SECRET = '0123456789abcdef0123456789abcdef';
    process.env.NEXT_PUBLIC_APP_URL = 'https://qrazora.rohitkumarjaiswal.in';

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
    capturedVerifyUrl = '';
    setEmailProviderForTests(testEmailProvider);
    vi.spyOn(dbModule, 'connectToDatabase').mockResolvedValue(mongoose);

    await Promise.all([
      User.deleteMany({}),
      VerificationToken.deleteMany({}),
      QrCode.deleteMany({}),
      ScanEvent.deleteMany({}),
      ScanDailyStat.deleteMany({}),
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('tracks scans with geo, UA, referrer, unique visitors, and idempotent daily stats without storing raw IPs', async () => {
    const cookieA = await registerAndVerifyUser('Alice', 'alice-an@example.com');
    const cookieB = await registerAndVerifyUser('Bob', 'bob-an@example.com');

    mockCookie(cookieA);
    const qrRes = await qrCreatePost(
      makeReq('http://localhost:3000/api/qr', 'POST', {
        title: 'Analytics Card',
        destinationUrl: 'https://qrazora.rohitkumarjaiswal.in/card',
      })
    );
    const qr = (await qrRes.json()).item;

    // 3 scans: 2 from IP1 (mobile Safari, IN/Mumbai), 1 from IP2 (desktop Chrome, US/NYC)
    const scan1 = await redirectGet(
      makeReq(`http://localhost:3000/r/${qr.shortCode}`, 'GET', undefined, {
        'x-forwarded-for': '203.0.113.10',
        'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
        'x-vercel-ip-country': 'IN',
        'x-vercel-ip-city': 'Mumbai',
        referer: 'https://linkedin.com/in/rohit?secret=token',
      }),
      { params: Promise.resolve({ shortCode: qr.shortCode }) }
    );
    expect(scan1.status).toBe(302);

    await redirectGet(
      makeReq(`http://localhost:3000/r/${qr.shortCode}`, 'GET', undefined, {
        'x-forwarded-for': '203.0.113.10',
        'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
        'x-vercel-ip-country': 'IN',
        'x-vercel-ip-city': 'Mumbai',
      }),
      { params: Promise.resolve({ shortCode: qr.shortCode }) }
    );

    await redirectGet(
      makeReq(`http://localhost:3000/r/${qr.shortCode}`, 'GET', undefined, {
        'x-forwarded-for': '198.51.100.42',
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
        'x-vercel-ip-country': 'US',
        'x-vercel-ip-city': 'New%20York',
      }),
      { params: Promise.resolve({ shortCode: qr.shortCode }) }
    );

    // Ensure raw IPs are never stored in ScanEvent
    const rawEvents = await ScanEvent.find({ qrCodeId: qr.id }).lean();
    expect(rawEvents).toHaveLength(3);
    expect(JSON.stringify(rawEvents)).not.toContain('203.0.113.10');
    expect(JSON.stringify(rawEvents)).not.toContain('198.51.100.42');

    // Test idempotency of rebuildDailyStatForDate
    const todayKey = toUtcDateKey(new Date());
    await rebuildDailyStatForDate(qr.id, rawEvents[0]!.ownerId!, todayKey);
    await rebuildDailyStatForDate(qr.id, rawEvents[0]!.ownerId!, todayKey);
    const stat = await ScanDailyStat.findOne({ qrCodeId: qr.id, date: todayKey }).lean();
    expect(stat?.totalScans).toBe(3);
    expect(stat?.uniqueVisitors).toBe(2);

    // Overview, timeline, devices, locations, referrers, and QR detail for Alice
    const ov = await (await overviewGet(makeReq('http://localhost:3000/api/analytics/overview?range=7d'))).json();
    expect(ov.totalScans).toBe(3);
    expect(ov.uniqueVisitors).toBe(2);

    const tl = await (await timelineGet(makeReq('http://localhost:3000/api/analytics/timeline?range=7d'))).json();
    expect(tl.timeline).toHaveLength(7);

    const dev = await (await devicesGet(makeReq('http://localhost:3000/api/analytics/devices?range=7d'))).json();
    expect(dev.deviceTypes.find((d: { name: string }) => d.name === 'mobile')?.count).toBe(2);

    const loc = await (await locationsGet(makeReq('http://localhost:3000/api/analytics/locations?range=7d'))).json();
    expect(loc.countries.find((c: { name: string }) => c.name === 'IN')?.count).toBe(2);
    expect(loc.cities.find((c: { city: string }) => c.city === 'New York')?.count).toBe(1);

    const ref = await (await referrersGet(makeReq('http://localhost:3000/api/analytics/referrers?range=7d'))).json();
    expect(ref.referrers.find((r: { name: string }) => r.name === 'linkedin.com')?.count).toBe(1);

    const detailRes = await qrDetailGet(
      makeReq(`http://localhost:3000/api/analytics/qr/${qr.id}?range=30d&page=1&limit=2`),
      { params: Promise.resolve({ id: qr.id }) }
    );
    expect(detailRes.status).toBe(200);
    const detail = await detailRes.json();
    expect(detail.history.items).toHaveLength(2);
    expect(detail.history.totalPages).toBe(2);

    // Free plan CSV export blocked
    const freeExport = await exportGet(makeReq('http://localhost:3000/api/analytics/export?range=7d'));
    expect(freeExport.status).toBe(403);

    // Bob cannot access Alice's analytics
    mockCookie(cookieB);
    const bobOv = await (await overviewGet(makeReq('http://localhost:3000/api/analytics/overview?range=7d'))).json();
    expect(bobOv.totalScans).toBe(0);

    const bobDetail = await qrDetailGet(
      makeReq(`http://localhost:3000/api/analytics/qr/${qr.id}`),
      { params: Promise.resolve({ id: qr.id }) }
    );
    expect(bobDetail.status).toBe(404);

    // Bob cannot access admin analytics
    const bobAdminRes = await adminAnalyticsGet(makeReq('http://localhost:3000/api/admin/analytics'));
    expect(bobAdminRes.status).toBe(403);
  });

  it('supports date range clamping, admin platform analytics, and CSV export', async () => {
    const clamped = parseAnalyticsDateRange({ range: '90d', maxRetentionDays: 14 });
    expect(clamped.days).toBe(14);

    const custom = parseAnalyticsDateRange({
      range: 'custom',
      from: '2026-12-01',
      to: '2026-12-05',
      maxRetentionDays: 365,
    });
    expect(custom.startKey).toBe('2026-12-01');
    expect(custom.endKey).toBe('2026-12-05');

    const adminRes = await adminLoginPost(
      makeReq('http://localhost:3000/api/auth/login', 'POST', {
        username: 'admin',
        password: 'super-secret-admin-password',
      })
    );
    mockCookie(adminRes.cookies.get(SESSION_COOKIE_NAME)?.value);

    const qrRes = await qrCreatePost(
      makeReq('http://localhost:3000/api/qr', 'POST', {
        title: 'Admin Export QR',
        destinationUrl: 'https://qrazora.rohitkumarjaiswal.in',
      })
    );
    const qr = (await qrRes.json()).item;

    await redirectGet(
      makeReq(`http://localhost:3000/r/${qr.shortCode}`, 'GET', undefined, {
        'x-forwarded-for': '203.0.113.55',
      }),
      { params: Promise.resolve({ shortCode: qr.shortCode }) }
    );

    const adminStatsRes = await adminAnalyticsGet(
      makeReq('http://localhost:3000/api/admin/analytics?range=30d')
    );
    expect(adminStatsRes.status).toBe(200);
    const adminStats = await adminStatsRes.json();
    expect(adminStats.totalScans).toBeGreaterThanOrEqual(1);

    const csvRes = await exportGet(
      makeReq('http://localhost:3000/api/analytics/export?range=30d')
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-type')).toContain('text/csv');
    const csvText = await csvRes.text();
    expect(csvText).toContain('scannedAt,shortCode,country,city');
    expect(csvText).toContain(qr.shortCode);
  });
});
