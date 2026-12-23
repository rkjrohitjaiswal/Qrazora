import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';
import * as nextHeaders from 'next/headers';
import * as dbModule from '@/lib/db';
import { createSessionToken, requireAuthApi, SESSION_COOKIE_NAME } from '@/lib/auth';
import { setEmailProviderForTests, type EmailProvider } from '@/lib/email';
import {
  checkDistributedRateLimit,
  resetRateLimiterForTests,
} from '@/lib/rate-limit';
import { toUtcDateKey } from '@/lib/analytics-parser';
import { User } from '@/models/User';
import { VerificationToken } from '@/models/VerificationToken';
import { QrCode } from '@/models/QrCode';
import { ScanEvent } from '@/models/ScanEvent';
import { ScanDailyStat } from '@/models/ScanDailyStat';
import { PlatformSetting } from '@/models/PlatformSetting';
import { AuditLog } from '@/models/AuditLog';

import { POST as registerPost } from '@/app/api/auth/register/route';
import { POST as verifyEmailPost } from '@/app/api/auth/verify-email/route';
import { POST as adminLoginPost } from '@/app/api/auth/login/route';
import { POST as qrCreatePost } from '@/app/api/qr/route';
import { GET as redirectGet } from '@/app/r/[shortCode]/route';
import { GET as adminOverviewGet } from '@/app/api/admin/overview/route';
import { GET as adminUsersGet } from '@/app/api/admin/users/route';
import {
  GET as adminUserGet,
  PATCH as adminUserPatch,
} from '@/app/api/admin/users/[id]/route';
import { GET as adminQrsGet } from '@/app/api/admin/qrs/route';
import { PATCH as adminQrPatch } from '@/app/api/admin/qrs/[id]/route';
import {
  GET as adminSettingsGet,
  PATCH as adminSettingsPatch,
} from '@/app/api/admin/settings/route';
import { GET as adminAuditGet } from '@/app/api/admin/audit-logs/route';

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

describe('Qrazora Phase 6: Admin Control Center & Security Hardening', () => {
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
    const user = await User.findOne({ email }).lean().exec();
    return { cookie, userId: String(user!._id) };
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
      PlatformSetting.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('denies non-admin access to all admin APIs and enforces CSRF origin checks', async () => {
    const { cookie } = await registerAndVerifyUser('Normal', 'normal6@example.com');
    mockCookie(cookie);

    expect((await adminOverviewGet(makeReq('http://localhost:3000/api/admin/overview'))).status).toBe(403);
    expect((await adminUsersGet(makeReq('http://localhost:3000/api/admin/users'))).status).toBe(403);
    expect((await adminQrsGet(makeReq('http://localhost:3000/api/admin/qrs'))).status).toBe(403);
    expect((await adminSettingsGet(makeReq('http://localhost:3000/api/admin/settings'))).status).toBe(403);
    expect((await adminAuditGet(makeReq('http://localhost:3000/api/admin/audit-logs'))).status).toBe(403);

    // Cross-site Origin blocked on state-changing requests
    const csrfRes = await registerPost(
      makeReq(
        'http://localhost:3000/api/auth/register',
        'POST',
        { name: 'Eve', email: 'eve@example.com', password: 'Password123' },
        { host: 'localhost:3000', origin: 'https://evil-attacker.example' }
      )
    );
    expect(csrfRes.status).toBe(403);
    expect((await csrfRes.json()).code).toBe('CSRF_ORIGIN_MISMATCH');
  });

  it('supports admin user management, session revocation, role self-protection, and audit logging', async () => {
    const { cookie: userCookie, userId } = await registerAndVerifyUser(
      'Alice Customer',
      'alice6@example.com'
    );

    const adminLogin = await adminLoginPost(
      makeReq('http://localhost:3000/api/auth/login', 'POST', {
        username: 'admin',
        password: 'super-secret-admin-password',
      })
    );
    const adminCookie = adminLogin.cookies.get(SESSION_COOKIE_NAME)?.value!;
    mockCookie(adminCookie);

    // Overview returns real DB counts
    const ovRes = await adminOverviewGet(makeReq('http://localhost:3000/api/admin/overview'));
    expect(ovRes.status).toBe(200);
    const ov = await ovRes.json();
    expect(ov.users.total).toBe(1);

    // Search & pagination
    const searchRes = await adminUsersGet(
      makeReq('http://localhost:3000/api/admin/users?q=alice6&page=1&limit=10')
    );
    expect((await searchRes.json()).items).toHaveLength(1);

    // Suspend user -> revokes active session immediately
    const suspRes = await adminUserPatch(
      makeReq(`http://localhost:3000/api/admin/users/${userId}`, 'PATCH', {
        status: 'suspended',
      }),
      { params: Promise.resolve({ id: userId }) }
    );
    expect(suspRes.status).toBe(200);

    mockCookie(userCookie);
    expect((await requireAuthApi()).errorResponse?.status).toBe(401);

    // Promote user to admin, then verify self-protection blocks self-demotion
    mockCookie(adminCookie);
    await adminUserPatch(
      makeReq(`http://localhost:3000/api/admin/users/${userId}`, 'PATCH', {
        status: 'active',
        role: 'admin',
      }),
      { params: Promise.resolve({ id: userId }) }
    );

    const promotedJwt = await createSessionToken({
      userId,
      ownerId: userId,
      username: 'Alice Customer',
      email: 'alice6@example.com',
      role: 'admin',
      planId: 'free',
      tokenVersion: 1,
    });
    mockCookie(promotedJwt);
    const selfDemote = await adminUserPatch(
      makeReq(`http://localhost:3000/api/admin/users/${userId}`, 'PATCH', {
        role: 'user',
      }),
      { params: Promise.resolve({ id: userId }) }
    );
    expect(selfDemote.status).toBe(400);
    expect((await selfDemote.json()).code).toBe('ADMIN_SELF_PROTECTION');

    // User detail & audit logs recorded
    const detailRes = await adminUserGet(
      makeReq(`http://localhost:3000/api/admin/users/${userId}`),
      { params: Promise.resolve({ id: userId }) }
    );
    expect(detailRes.status).toBe(200);
    const auditRes = await adminAuditGet(
      makeReq('http://localhost:3000/api/admin/audit-logs')
    );
    expect((await auditRes.json()).items.length).toBeGreaterThanOrEqual(2);
  });

  it('moderates QRs without leaking sensitive payloads, enforces platform settings, and preserves redirects under scan quota exhaustion', async () => {
    const { cookie: userCookie, userId } = await registerAndVerifyUser(
      'QuotaUser',
      'quota6@example.com'
    );

    const adminLogin = await adminLoginPost(
      makeReq('http://localhost:3000/api/auth/login', 'POST', {
        username: 'admin',
        password: 'super-secret-admin-password',
      })
    );
    const adminCookie = adminLogin.cookies.get(SESSION_COOKIE_NAME)?.value!;

    // Admin creates a Wi-Fi QR; /api/admin/qrs must NOT expose the Wi-Fi password
    mockCookie(adminCookie);
    await qrCreatePost(
      makeReq('http://localhost:3000/api/qr', 'POST', {
        title: 'Secret Wifi',
        qrType: 'wifi',
        payload: { ssid: 'CorpNet', password: 'HiddenWifiPassword99', encryption: 'WPA' },
      })
    );
    const qrsRes = await adminQrsGet(makeReq('http://localhost:3000/api/admin/qrs?q=Secret'));
    const qrsText = JSON.stringify(await qrsRes.json());
    expect(qrsText).not.toContain('HiddenWifiPassword99');

    // Customer creates a URL QR
    mockCookie(userCookie);
    const qrRes = await qrCreatePost(
      makeReq('http://localhost:3000/api/qr', 'POST', {
        title: 'Quota Card',
        destinationUrl: 'https://qrazora.rohitkumarjaiswal.in/quota',
      })
    );
    const qr = (await qrRes.json()).item;

    // Exhaust customer's 1,000 monthly scan quota
    await ScanDailyStat.create({
      qrCodeId: qr.id,
      ownerId: userId,
      date: toUtcDateKey(new Date()),
      totalScans: 1000,
      uniqueVisitors: 500,
    });

    // Physical QR redirect STILL returns 302, while detailed ScanEvent tracking is paused!
    const redirRes = await redirectGet(
      makeReq(`http://localhost:3000/r/${qr.shortCode}`),
      { params: Promise.resolve({ shortCode: qr.shortCode }) }
    );
    expect(redirRes.status).toBe(302);
    expect(redirRes.headers.get('location')).toBe(
      'https://qrazora.rohitkumarjaiswal.in/quota'
    );
    expect(await ScanEvent.countDocuments({ qrCodeId: qr.id })).toBe(0);

    // Admin pauses QR via moderation & disables registration via settings
    mockCookie(adminCookie);
    const modRes = await adminQrPatch(
      makeReq(`http://localhost:3000/api/admin/qrs/${qr.id}`, 'PATCH', {
        status: 'paused',
      }),
      { params: Promise.resolve({ id: qr.id }) }
    );
    expect(modRes.status).toBe(200);

    const setRes = await adminSettingsPatch(
      makeReq('http://localhost:3000/api/admin/settings', 'PATCH', {
        registrationEnabled: false,
      })
    );
    expect(setRes.status).toBe(200);

    const blockedSignup = await registerPost(
      makeReq('http://localhost:3000/api/auth/register', 'POST', {
        name: 'Late User',
        email: 'late@example.com',
        password: 'Password123',
      })
    );
    expect(blockedSignup.status).toBe(403);
    expect((await blockedSignup.json()).code).toBe('REGISTRATION_DISABLED');

    // Distributed rate limiter fallback works
    const rl1 = await checkDistributedRateLimit('phase6-test', 2, 60_000);
    const rl2 = await checkDistributedRateLimit('phase6-test', 2, 60_000);
    const rl3 = await checkDistributedRateLimit('phase6-test', 2, 60_000);
    expect(rl1.allowed).toBe(true);
    expect(rl2.allowed).toBe(true);
    expect(rl3.allowed).toBe(false);
  });
});
