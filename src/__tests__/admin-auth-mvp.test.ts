import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';
import * as nextHeaders from 'next/headers';
import {
  SESSION_COOKIE_NAME,
  hashPassword,
  requireAdminApi,
} from '@/lib/auth';
import { resetRateLimiterForTests } from '@/lib/rate-limit';
import { AuditLog } from '@/models/AuditLog';
import { User } from '@/models/User';

import { POST as adminLoginPost } from '@/app/api/auth/login/route';
import { POST as registerPost } from '@/app/api/auth/register/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { PATCH as accountPatch } from '@/app/api/account/route';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
  headers: vi.fn(async () => new Headers()),
}));

function mockCookie(token?: string) {
  vi.mocked(nextHeaders.cookies).mockResolvedValue({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && token
        ? { name: SESSION_COOKIE_NAME, value: token }
        : undefined,
  } as never);
}

function makeReq(url: string, method = 'GET', body?: unknown) {
  return new NextRequest(url, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('Qrazora MVP Simplified Admin Authentication', () => {
  let mongod: MongoMemoryServer;
  const originalEnv = { ...process.env };

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongod.getUri();
    process.env.ADMIN_USERNAME = 'admin';
    process.env.ADMIN_PASSWORD = 'super-secret-admin-password';
    process.env.ADMIN_SESSION_SECRET = 'test-session-secret-with-at-least-32-chars';
    process.env.ADMIN_LEGACY_LOGIN_ENABLED = 'false';
    process.env.NEXT_PUBLIC_APP_URL = 'http://localhost:3000';
    await mongoose.connect(process.env.MONGODB_URI);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
    process.env = originalEnv;
  });

  beforeEach(async () => {
    resetRateLimiterForTests();
    await Promise.all([User.deleteMany({}), AuditLog.deleteMany({})]);
    mockCookie(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('authenticates database admin via email/password, enforces role checks, revokes sessions on password change/logout, and rejects legacy login', async () => {
    await User.create({
      name: 'Primary Admin',
      email: 'owner@qrazora.test',
      passwordHash: await hashPassword('AdminPassword123'),
      role: 'admin',
      status: 'active',
      emailVerified: true,
      planId: 'business',
      tokenVersion: 0,
    });

    // Legacy env-admin login is rejected when disabled
    const legacyRes = await adminLoginPost(
      makeReq('http://localhost:3000/api/auth/login', 'POST', {
        username: 'admin',
        password: 'super-secret-admin-password',
      })
    );
    expect(legacyRes.status).toBe(401);

    // DB admin login succeeds with HttpOnly cookie
    const loginRes = await adminLoginPost(
      makeReq('http://localhost:3000/api/auth/login', 'POST', {
        email: 'owner@qrazora.test',
        password: 'AdminPassword123',
      })
    );
    expect(loginRes.status).toBe(200);
    const cookie = loginRes.cookies.get(SESSION_COOKIE_NAME);
    expect(cookie?.value).toBeTruthy();
    expect(cookie?.httpOnly).toBe(true);

    mockCookie(cookie!.value);
    expect((await requireAdminApi()).session?.role).toBe('admin');

    // Password change revokes prior sessions
    const pwRes = await accountPatch(
      makeReq('http://localhost:3000/api/account', 'PATCH', {
        currentPassword: 'AdminPassword123',
        newPassword: 'NewAdminPassword456',
      })
    );
    expect(pwRes.status).toBe(200);
    const newCookie = pwRes.cookies.get(SESSION_COOKIE_NAME)?.value!;

    mockCookie(cookie!.value);
    expect((await requireAdminApi()).errorResponse?.status).toBe(401);

    mockCookie(newCookie);
    expect((await requireAdminApi()).session?.role).toBe('admin');

    // Logout all invalidates active session
    await logoutPost(
      makeReq('http://localhost:3000/api/auth/logout', 'POST', { allDevices: true })
    );
    mockCookie(newCookie);
    expect((await requireAdminApi()).errorResponse?.status).toBe(401);

    // Customer cannot access admin routes or log in via admin endpoint
    const regRes = await registerPost(
      makeReq('http://localhost:3000/api/auth/register', 'POST', {
        name: 'Customer',
        email: 'cust@qrazora.test',
        password: 'CustomerPass123',
      })
    );
    mockCookie(regRes.cookies.get(SESSION_COOKIE_NAME)?.value);
    expect((await requireAdminApi()).errorResponse?.status).toBe(403);

    const custAdminAttempt = await adminLoginPost(
      makeReq('http://localhost:3000/api/auth/login', 'POST', {
        email: 'cust@qrazora.test',
        password: 'CustomerPass123',
      })
    );
    expect(custAdminAttempt.status).toBe(401);
  });
});
