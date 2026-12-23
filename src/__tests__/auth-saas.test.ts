import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';
import * as nextHeaders from 'next/headers';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
}));
import * as dbModule from '@/lib/db';
import {
  createSessionToken,
  hashOpaqueToken,
  hashPassword,
  requireAdminApi,
  requireAuthApi,
  SESSION_COOKIE_NAME,
  verifyPassword,
  verifySessionToken,
} from '@/lib/auth';
import { setEmailProviderForTests, type EmailProvider } from '@/lib/email';
import { resetRateLimiterForTests } from '@/lib/rate-limit';
import { signupSchema } from '@/lib/validation';
import { createQrCode } from '@/lib/qr-service';
import { User } from '@/models/User';
import { VerificationToken } from '@/models/VerificationToken';
import { QrCode } from '@/models/QrCode';
import { ScanEvent } from '@/models/ScanEvent';
import { AuditLog } from '@/models/AuditLog';

import { POST as registerPost } from '@/app/api/auth/register/route';
import { POST as signinPost } from '@/app/api/auth/signin/route';
import { POST as adminLoginPost } from '@/app/api/auth/login/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { POST as verifyEmailPost } from '@/app/api/auth/verify-email/route';
import { POST as forgotPasswordPost } from '@/app/api/auth/forgot-password/route';
import { POST as resetPasswordPost } from '@/app/api/auth/reset-password/route';
import { GET as qrListGet, POST as qrCreatePost } from '@/app/api/qr/route';
import {
  GET as qrByIdGet,
  PATCH as qrByIdPatch,
  DELETE as qrByIdDelete,
} from '@/app/api/qr/[id]/route';
import { GET as redirectGet } from '@/app/r/[shortCode]/route';

function makeJsonRequest(url: string, body: unknown, headers?: Record<string, string>) {
  return new NextRequest(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function mockCookieStore(cookieValue: string | undefined) {
  vi.mocked(nextHeaders.cookies).mockResolvedValue({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && cookieValue
        ? { name, value: cookieValue }
        : undefined,
  } as unknown as Awaited<ReturnType<typeof nextHeaders.cookies>>);
}

describe('Qrazora Phase 1: Multi-User Auth, Recovery & Authorization', () => {
  let mongoServer: MongoMemoryServer;
  let capturedVerificationUrl = '';
  let capturedResetUrl = '';

  const testEmailProvider: EmailProvider = {
    name: 'test-capture',
    async sendVerificationEmail(payload) {
      capturedVerificationUrl = payload.verificationUrl;
      return { sent: true, provider: 'test-capture' };
    },
    async sendPasswordResetEmail(payload) {
      capturedResetUrl = payload.resetUrl;
      return { sent: true, provider: 'test-capture' };
    },
  };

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
    capturedVerificationUrl = '';
    capturedResetUrl = '';
    setEmailProviderForTests(testEmailProvider);
    vi.spyOn(dbModule, 'connectToDatabase').mockResolvedValue(mongoose);

    await Promise.all([
      User.deleteMany({}),
      VerificationToken.deleteMany({}),
      QrCode.deleteMany({}),
      ScanEvent.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates signup payloads and hashes passwords with bcrypt', async () => {
    expect(
      signupSchema.safeParse({ name: 'A', email: 'bad', password: 'short' }).success
    ).toBe(false);
    expect(
      signupSchema.safeParse({
        name: 'Alex',
        email: 'alex@example.com',
        password: 'onlyletters',
      }).success
    ).toBe(false);
    expect(
      signupSchema.safeParse({
        name: 'Alex',
        email: 'Alex@Example.com',
        password: 'Password123',
      }).success
    ).toBe(true);

    const hash = await hashPassword('Password123');
    expect(hash).not.toBe('Password123');
    expect(await verifyPassword('Password123', hash)).toBe(true);
    expect(await verifyPassword('WrongPass123', hash)).toBe(false);
  });

  it('registers a customer, rejects duplicate email, and sets session cookie', async () => {
    const res1 = await registerPost(
      makeJsonRequest('http://localhost:3000/api/auth/register', {
        name: 'Alex Mercer',
        email: 'Alex@Example.com',
        password: 'Password123',
      })
    );
    expect(res1.status).toBe(201);
    const data1 = await res1.json();
    expect(data1.authenticated).toBe(true);
    expect(data1.user.email).toBe('alex@example.com');
    expect(data1.user.role).toBe('user');
    expect(data1.user.planId).toBe('free');
    expect(res1.cookies.get(SESSION_COOKIE_NAME)?.value).toBeTruthy();
    expect(capturedVerificationUrl).toContain('/verify-email?token=');

    const res2 = await registerPost(
      makeJsonRequest('http://localhost:3000/api/auth/register', {
        name: 'Alex Clone',
        email: 'alex@example.com',
        password: 'Password123',
      })
    );
    expect(res2.status).toBe(409);
  });

  it('handles customer login success, failure, and suspended account rejection', async () => {
    await registerPost(
      makeJsonRequest('http://localhost:3000/api/auth/register', {
        name: 'Priya',
        email: 'priya@example.com',
        password: 'Password123',
      })
    );

    const badLogin = await signinPost(
      makeJsonRequest('http://localhost:3000/api/auth/signin', {
        email: 'priya@example.com',
        password: 'WrongPassword1',
      })
    );
    expect(badLogin.status).toBe(401);

    const goodLogin = await signinPost(
      makeJsonRequest('http://localhost:3000/api/auth/signin', {
        email: 'priya@example.com',
        password: 'Password123',
      })
    );
    expect(goodLogin.status).toBe(200);
    const token = goodLogin.cookies.get(SESSION_COOKIE_NAME)?.value;
    expect(token).toBeTruthy();

    await User.updateOne({ email: 'priya@example.com' }, { $set: { status: 'suspended' } });
    const suspendedLogin = await signinPost(
      makeJsonRequest('http://localhost:3000/api/auth/signin', {
        email: 'priya@example.com',
        password: 'Password123',
      })
    );
    expect(suspendedLogin.status).toBe(403);
  });

  it('verifies email tokens once and rejects expired or reused tokens', async () => {
    await registerPost(
      makeJsonRequest('http://localhost:3000/api/auth/register', {
        name: 'Sam',
        email: 'sam@example.com',
        password: 'Password123',
      })
    );

    const token = new URL(capturedVerificationUrl).searchParams.get('token')!;
    const verifyRes = await verifyEmailPost(
      makeJsonRequest('http://localhost:3000/api/auth/verify-email', { token })
    );
    expect(verifyRes.status).toBe(200);

    const user = await User.findOne({ email: 'sam@example.com' }).lean();
    expect(user?.emailVerified).toBe(true);

    // Single-use check: second attempt must fail
    const reuseRes = await verifyEmailPost(
      makeJsonRequest('http://localhost:3000/api/auth/verify-email', { token })
    );
    expect(reuseRes.status).toBe(400);

    // Expired token check
    const expiredRaw = 'expiredtoken0123456789abcdef0123456789';
    await VerificationToken.create({
      userId: user!._id,
      email: user!.email,
      tokenHash: hashOpaqueToken(expiredRaw),
      type: 'email_verify',
      expiresAt: new Date(Date.now() - 10_000),
    });
    const expiredRes = await verifyEmailPost(
      makeJsonRequest('http://localhost:3000/api/auth/verify-email', { token: expiredRaw })
    );
    expect(expiredRes.status).toBe(400);
  });

  it('resets password, revokes prior sessions, and clears cookie on logout', async () => {
    const regRes = await registerPost(
      makeJsonRequest('http://localhost:3000/api/auth/register', {
        name: 'Jordan',
        email: 'jordan@example.com',
        password: 'Password123',
      })
    );
    const oldToken = regRes.cookies.get(SESSION_COOKIE_NAME)?.value;
    mockCookieStore(oldToken);
    expect((await requireAuthApi()).session?.email).toBe('jordan@example.com');

    const forgotRes = await forgotPasswordPost(
      makeJsonRequest('http://localhost:3000/api/auth/forgot-password', {
        email: 'jordan@example.com',
      })
    );
    expect(forgotRes.status).toBe(200);
    const resetToken = new URL(capturedResetUrl).searchParams.get('token')!;

    const resetRes = await resetPasswordPost(
      makeJsonRequest('http://localhost:3000/api/auth/reset-password', {
        token: resetToken,
        password: 'NewPassword456',
      })
    );
    expect(resetRes.status).toBe(200);

    // Old JWT is now revoked because tokenVersion incremented
    mockCookieStore(oldToken);
    expect((await requireAuthApi()).errorResponse?.status).toBe(401);

    // New password works
    const newLoginRes = await signinPost(
      makeJsonRequest('http://localhost:3000/api/auth/signin', {
        email: 'jordan@example.com',
        password: 'NewPassword456',
      })
    );
    expect(newLoginRes.status).toBe(200);

    // Logout clears cookie
    const logoutRes = await logoutPost(
      makeJsonRequest('http://localhost:3000/api/auth/logout', {})
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.cookies.get(SESSION_COOKIE_NAME)?.value).toBe('');
  });

  it('separates user and admin authorization while preserving legacy admin login and /r/[shortCode]', async () => {
    // Customer cannot access admin API
    const regRes = await registerPost(
      makeJsonRequest('http://localhost:3000/api/auth/register', {
        name: 'Regular User',
        email: 'user@example.com',
        password: 'Password123',
      })
    );
    const userCookie = regRes.cookies.get(SESSION_COOKIE_NAME)?.value;
    mockCookieStore(userCookie);
    expect((await requireAuthApi()).session?.role).toBe('user');
    expect((await requireAdminApi()).errorResponse?.status).toBe(403);

    // Existing admin login still works
    const adminRes = await adminLoginPost(
      makeJsonRequest('http://localhost:3000/api/auth/login', {
        username: 'admin',
        password: 'super-secret-admin-password',
      })
    );
    expect(adminRes.status).toBe(200);
    const adminCookie = adminRes.cookies.get(SESSION_COOKIE_NAME)?.value;
    mockCookieStore(adminCookie);
    expect((await requireAdminApi()).session?.role).toBe('admin');

    // Backward-compatible legacy JWT without role field still decodes as admin
    const legacyJwt = await createSessionToken({ username: 'admin', ownerId: 'admin' });
    const decodedLegacy = await verifySessionToken(legacyJwt);
    expect(decodedLegacy?.role).toBe('admin');
    expect(decodedLegacy?.ownerId).toBe('admin');

    // Existing admin QR redirect /r/[shortCode] still returns 302
    const adminQr = await createQrCode(
      { title: 'Legacy Visiting Card', destinationUrl: 'https://qrazora.rohitkumarjaiswal.in' },
      'admin'
    );
    const redirectRes = await redirectGet(
      new NextRequest(`http://localhost:3000/r/${adminQr.shortCode}`),
      { params: Promise.resolve({ shortCode: adminQr.shortCode }) }
    );
    expect(redirectRes.status).toBe(302);
    expect(redirectRes.headers.get('location')).toBe('https://qrazora.rohitkumarjaiswal.in/');
  });

  it('blocks unverified customers from all QR endpoints with 403 EMAIL_NOT_VERIFIED, unlocks immediately on verification, and enforces isolation & admin access', async () => {
    // 1. Register unverified customer A
    const regA = await registerPost(
      makeJsonRequest('http://localhost:3000/api/auth/register', {
        name: 'Unverified User',
        email: 'unverified@example.com',
        password: 'Password123',
      })
    );
    const cookieA = regA.cookies.get(SESSION_COOKIE_NAME)?.value;
    const verifyUrlA = capturedVerificationUrl;
    mockCookieStore(cookieA);

    const dummyId = new mongoose.Types.ObjectId().toString();
    const idCtx = { params: Promise.resolve({ id: dummyId }) };

    // All 5 protected QR endpoints must return 403 EMAIL_NOT_VERIFIED
    const unverifiedResponses = await Promise.all([
      qrListGet(new NextRequest('http://localhost:3000/api/qr')),
      qrCreatePost(
        makeJsonRequest('http://localhost:3000/api/qr', {
          title: 'Blocked QR',
          destinationUrl: 'https://example.com',
        })
      ),
      qrByIdGet(new NextRequest(`http://localhost:3000/api/qr/${dummyId}`), idCtx),
      qrByIdPatch(
        new NextRequest(`http://localhost:3000/api/qr/${dummyId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Blocked Update' }),
        }),
        idCtx
      ),
      qrByIdDelete(
        new NextRequest(`http://localhost:3000/api/qr/${dummyId}`, { method: 'DELETE' }),
        idCtx
      ),
    ]);

    for (const res of unverifiedResponses) {
      expect(res.status).toBe(403);
      const body = await res.json();
      expect(body.code).toBe('EMAIL_NOT_VERIFIED');
    }

    // 2. Verify email using token — same cookieA must immediately work without re-login
    const tokenA = new URL(verifyUrlA).searchParams.get('token')!;
    const verifyRes = await verifyEmailPost(
      makeJsonRequest('http://localhost:3000/api/auth/verify-email', { token: tokenA })
    );
    expect(verifyRes.status).toBe(200);

    const createRes = await qrCreatePost(
      makeJsonRequest('http://localhost:3000/api/qr', {
        title: 'Verified QR',
        destinationUrl: 'https://example.com/verified',
      })
    );
    expect(createRes.status).toBe(201);
    const createdItem = (await createRes.json()).item;

    const listRes = await qrListGet(new NextRequest('http://localhost:3000/api/qr'));
    expect(listRes.status).toBe(200);
    expect((await listRes.json()).items).toHaveLength(1);

    // 3. Register & verify customer B — cannot access customer A's QR
    const regB = await registerPost(
      makeJsonRequest('http://localhost:3000/api/auth/register', {
        name: 'Other Verified User',
        email: 'other-verified@example.com',
        password: 'Password123',
      })
    );
    const cookieB = regB.cookies.get(SESSION_COOKIE_NAME)?.value;
    const tokenB = new URL(capturedVerificationUrl).searchParams.get('token')!;
    await verifyEmailPost(
      makeJsonRequest('http://localhost:3000/api/auth/verify-email', { token: tokenB })
    );
    mockCookieStore(cookieB);

    const itemCtxA = { params: Promise.resolve({ id: createdItem.id }) };
    expect(
      (await qrByIdGet(new NextRequest(`http://localhost:3000/api/qr/${createdItem.id}`), itemCtxA))
        .status
    ).toBe(404);
    expect(
      (
        await qrByIdPatch(
          new NextRequest(`http://localhost:3000/api/qr/${createdItem.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: 'Hijack' }),
          }),
          itemCtxA
        )
      ).status
    ).toBe(404);
    expect(
      (
        await qrByIdDelete(
          new NextRequest(`http://localhost:3000/api/qr/${createdItem.id}`, { method: 'DELETE' }),
          itemCtxA
        )
      ).status
    ).toBe(404);

    // 4. Customer A can update & delete their own QR
    mockCookieStore(cookieA);
    expect(
      (
        await qrByIdPatch(
          new NextRequest(`http://localhost:3000/api/qr/${createdItem.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: 'Updated Verified QR' }),
          }),
          itemCtxA
        )
      ).status
    ).toBe(200);
    expect(
      (
        await qrByIdDelete(
          new NextRequest(`http://localhost:3000/api/qr/${createdItem.id}`, { method: 'DELETE' }),
          itemCtxA
        )
      ).status
    ).toBe(200);

    // 5. Admin remains fully functional without customer email verification
    const adminRes = await adminLoginPost(
      makeJsonRequest('http://localhost:3000/api/auth/login', {
        username: 'admin',
        password: 'super-secret-admin-password',
      })
    );
    mockCookieStore(adminRes.cookies.get(SESSION_COOKIE_NAME)?.value);
    const adminCreateRes = await qrCreatePost(
      makeJsonRequest('http://localhost:3000/api/qr', {
        title: 'Admin QR',
        destinationUrl: 'https://qrazora.rohitkumarjaiswal.in',
      })
    );
    expect(adminCreateRes.status).toBe(201);
  });
});
