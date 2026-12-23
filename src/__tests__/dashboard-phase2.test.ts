import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';
import * as nextHeaders from 'next/headers';
import * as dbModule from '@/lib/db';
import { SESSION_COOKIE_NAME } from '@/lib/auth';
import { setEmailProviderForTests, type EmailProvider } from '@/lib/email';
import { resetRateLimiterForTests } from '@/lib/rate-limit';
import { User } from '@/models/User';
import { VerificationToken } from '@/models/VerificationToken';
import { QrCode } from '@/models/QrCode';
import { ScanEvent } from '@/models/ScanEvent';
import { Folder } from '@/models/Folder';
import { AuditLog } from '@/models/AuditLog';

import { POST as registerPost } from '@/app/api/auth/register/route';
import { POST as verifyEmailPost } from '@/app/api/auth/verify-email/route';
import { POST as adminLoginPost } from '@/app/api/auth/login/route';
import { GET as qrListGet, POST as qrCreatePost } from '@/app/api/qr/route';
import { POST as qrDuplicatePost } from '@/app/api/qr/[id]/duplicate/route';
import { POST as qrBulkPost } from '@/app/api/qr/bulk/route';
import { GET as foldersGet, POST as foldersPost } from '@/app/api/folders/route';
import { PATCH as folderPatch, DELETE as folderDelete } from '@/app/api/folders/[id]/route';
import { GET as redirectGet } from '@/app/r/[shortCode]/route';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
}));

function makeRequest(url: string, method = 'GET', body?: unknown) {
  return new NextRequest(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

function mockCookie(value: string | undefined) {
  vi.mocked(nextHeaders.cookies).mockResolvedValue({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && value ? { name, value } : undefined,
  } as unknown as Awaited<ReturnType<typeof nextHeaders.cookies>>);
}

describe('Qrazora Phase 2: Dashboard, Folders, Pagination, Bulk & Quotas', () => {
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
      makeRequest('http://localhost:3000/api/auth/register', 'POST', {
        name,
        email,
        password: 'Password123',
      })
    );
    const cookie = res.cookies.get(SESSION_COOKIE_NAME)?.value;
    const token = new URL(capturedVerifyUrl).searchParams.get('token')!;
    await verifyEmailPost(
      makeRequest('http://localhost:3000/api/auth/verify-email', 'POST', { token })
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
      Folder.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('supports Folder CRUD, ownership isolation, and unverified blocking', async () => {
    // Unverified user blocked
    const unverifiedRes = await registerPost(
      makeRequest('http://localhost:3000/api/auth/register', 'POST', {
        name: 'Unverified',
        email: 'unverified-folder@example.com',
        password: 'Password123',
      })
    );
    mockCookie(unverifiedRes.cookies.get(SESSION_COOKIE_NAME)?.value);
    expect((await foldersGet(makeRequest('http://localhost:3000/api/folders'))).status).toBe(
      403
    );

    const cookieA = await registerAndVerifyUser('Alice', 'alice-f@example.com');
    const cookieB = await registerAndVerifyUser('Bob', 'bob-f@example.com');

    mockCookie(cookieA);
    const createRes = await foldersPost(
      makeRequest('http://localhost:3000/api/folders', 'POST', {
        name: 'Visiting Cards',
        color: '#E87945',
      })
    );
    expect(createRes.status).toBe(201);
    const folder = (await createRes.json()).item;

    // Duplicate folder name rejected
    const dupRes = await foldersPost(
      makeRequest('http://localhost:3000/api/folders', 'POST', {
        name: 'Visiting Cards',
        color: '#E87945',
      })
    );
    expect(dupRes.status).toBe(409);

    // Assign QR to folder
    const qrRes = await qrCreatePost(
      makeRequest('http://localhost:3000/api/qr', 'POST', {
        title: 'Alice Card',
        destinationUrl: 'https://example.com/alice',
        folderId: folder.id,
      })
    );
    expect(qrRes.status).toBe(201);
    const qrItem = (await qrRes.json()).item;
    expect(qrItem.folderId).toBe(folder.id);

    // Bob cannot rename or delete Alice's folder
    mockCookie(cookieB);
    expect(
      (
        await folderPatch(
          makeRequest(`http://localhost:3000/api/folders/${folder.id}`, 'PATCH', {
            name: 'Hijack',
          }),
          { params: Promise.resolve({ id: folder.id }) }
        )
      ).status
    ).toBe(404);
    expect(
      (
        await folderDelete(
          makeRequest(`http://localhost:3000/api/folders/${folder.id}`, 'DELETE'),
          { params: Promise.resolve({ id: folder.id }) }
        )
      ).status
    ).toBe(404);

    // Alice deletes folder -> QR's folderId is unset to null
    mockCookie(cookieA);
    expect(
      (
        await folderDelete(
          makeRequest(`http://localhost:3000/api/folders/${folder.id}`, 'DELETE'),
          { params: Promise.resolve({ id: folder.id }) }
        )
      ).status
    ).toBe(200);

    const updatedQr = await QrCode.findById(qrItem.id).lean();
    expect(updatedQr?.folderId).toBeNull();
  });

  it('supports server-side search, filters, pagination, duplicate, bulk operations, and free-plan quota', async () => {
    const cookieA = await registerAndVerifyUser('Alice', 'alice-q@example.com');
    const cookieB = await registerAndVerifyUser('Bob', 'bob-q@example.com');

    mockCookie(cookieA);
    const createdIds: string[] = [];
    for (let i = 1; i <= 4; i++) {
      const res = await qrCreatePost(
        makeRequest('http://localhost:3000/api/qr', 'POST', {
          title: `Campaign ${i}`,
          destinationUrl: `https://example.com/c/${i}`,
        })
      );
      expect(res.status).toBe(201);
      createdIds.push((await res.json()).item.id);
    }

    // Duplicate 1 QR -> reaches 5/5 Free plan limit
    const dupRes = await qrDuplicatePost(
      makeRequest(`http://localhost:3000/api/qr/${createdIds[0]}/duplicate`, 'POST'),
      { params: Promise.resolve({ id: createdIds[0] }) }
    );
    expect(dupRes.status).toBe(201);

    // 6th QR blocked by Free plan quota
    const overQuotaRes = await qrCreatePost(
      makeRequest('http://localhost:3000/api/qr', 'POST', {
        title: 'Over Quota',
        destinationUrl: 'https://example.com/over',
      })
    );
    expect(overQuotaRes.status).toBe(403);
    expect((await overQuotaRes.json()).code).toBe('PLAN_QUOTA_EXCEEDED');

    // Pagination (limit=2, page=2)
    const page2Res = await qrListGet(
      makeRequest('http://localhost:3000/api/qr?page=2&limit=2')
    );
    expect(page2Res.status).toBe(200);
    const page2 = await page2Res.json();
    expect(page2.items).toHaveLength(2);
    expect(page2.pagination.totalFiltered).toBe(5);
    expect(page2.pagination.totalPages).toBe(3);

    // Search by title
    const searchRes = await qrListGet(
      makeRequest('http://localhost:3000/api/qr?q=Campaign%203')
    );
    expect((await searchRes.json()).items).toHaveLength(1);

    // Bulk pause 2 QRs
    const bulkPause = await qrBulkPost(
      makeRequest('http://localhost:3000/api/qr/bulk', 'POST', {
        ids: createdIds.slice(0, 2),
        action: 'pause',
      })
    );
    expect(bulkPause.status).toBe(200);
    expect((await bulkPause.json()).affectedCount).toBe(2);

    // Filter by paused
    const pausedRes = await qrListGet(
      makeRequest('http://localhost:3000/api/qr?status=paused')
    );
    expect((await pausedRes.json()).items).toHaveLength(2);

    // Bob cannot bulk-delete Alice's QRs
    mockCookie(cookieB);
    const bobBulk = await qrBulkPost(
      makeRequest('http://localhost:3000/api/qr/bulk', 'POST', {
        ids: createdIds,
        action: 'delete',
      })
    );
    expect((await bobBulk.json()).affectedCount).toBe(0);

    // Alice bulk-deletes 2 QRs
    mockCookie(cookieA);
    const aliceBulkDel = await qrBulkPost(
      makeRequest('http://localhost:3000/api/qr/bulk', 'POST', {
        ids: createdIds.slice(0, 2),
        action: 'delete',
      })
    );
    expect((await aliceBulkDel.json()).affectedCount).toBe(2);
  });

  it('preserves admin permissions and existing /r/[shortCode] redirects', async () => {
    const adminRes = await adminLoginPost(
      makeRequest('http://localhost:3000/api/auth/login', 'POST', {
        username: 'admin',
        password: 'super-secret-admin-password',
      })
    );
    expect(adminRes.status).toBe(200);
    mockCookie(adminRes.cookies.get(SESSION_COOKIE_NAME)?.value);

    const adminQrRes = await qrCreatePost(
      makeRequest('http://localhost:3000/api/qr', 'POST', {
        title: 'Admin Card',
        destinationUrl: 'https://qrazora.rohitkumarjaiswal.in/card',
      })
    );
    expect(adminQrRes.status).toBe(201);
    const adminQr = (await adminQrRes.json()).item;

    const redirectRes = await redirectGet(
      makeRequest(`http://localhost:3000/r/${adminQr.shortCode}`),
      { params: Promise.resolve({ shortCode: adminQr.shortCode }) }
    );
    expect(redirectRes.status).toBe(302);
    expect(redirectRes.headers.get('location')).toBe(
      'https://qrazora.rohitkumarjaiswal.in/card'
    );
  });
});
