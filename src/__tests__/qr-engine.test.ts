import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import QRCode from 'qrcode';
import { generateShortCode } from '@/lib/shortcode';
import {
  createQrSchema,
  isSafeDestinationUrl,
  shortCodeSchema,
  updateQrSchema,
} from '@/lib/validation';
import { isTemporaryDeploymentUrl, buildPermanentRedirectUrl } from '@/lib/env';
import { checkRateLimit, resetRateLimiterForTests } from '@/lib/rate-limit';
import {
  createSessionToken,
  verifyAdminCredentials,
  verifySessionToken,
} from '@/lib/auth';
import {
  createQrCode,
  deleteQrCode,
  getQrCodeById,
  listQrCodes,
  resolveAndTrackRedirect,
  updateQrCode,
} from '@/lib/qr-service';
import { QrCode } from '@/models/QrCode';
import { ScanEvent } from '@/models/ScanEvent';

describe('Qrazora Validation & Security Primitives', () => {
  it('generates unique cryptographically random short codes', () => {
    const codes = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const code = generateShortCode(8);
      expect(shortCodeSchema.safeParse(code).success).toBe(true);
      codes.add(code);
    }
    expect(codes.size).toBe(200);
  });

  it('blocks unsafe redirect destinations and allows valid public https URLs', () => {
    expect(isSafeDestinationUrl('https://qrazora.com/card')).toBe(true);
    expect(isSafeDestinationUrl('http://example.org/profile?v=1')).toBe(true);

    expect(isSafeDestinationUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeDestinationUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeDestinationUrl('http://localhost:3000/admin')).toBe(false);
    expect(isSafeDestinationUrl('http://127.0.0.1:8080')).toBe(false);
    expect(isSafeDestinationUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafeDestinationUrl('http://192.168.1.1/router')).toBe(false);
    expect(isSafeDestinationUrl('https://user:pass@example.com')).toBe(false);
  });

  it('validates createQrSchema and updateQrSchema with Zod', () => {
    const valid = createQrSchema.safeParse({
      title: 'Visiting Card',
      destinationUrl: 'https://example.com',
    });
    expect(valid.success).toBe(true);

    const invalid = createQrSchema.safeParse({
      title: '',
      destinationUrl: 'javascript:void(0)',
    });
    expect(invalid.success).toBe(false);

    const emptyUpdate = updateQrSchema.safeParse({});
    expect(emptyUpdate.success).toBe(false);
  });

  it('detects temporary deployment URLs and builds permanent /r/ URLs', () => {
    expect(isTemporaryDeploymentUrl('http://localhost:3000')).toBe(true);
    expect(isTemporaryDeploymentUrl('https://qrazora-git-main-team.vercel.app')).toBe(true);
    expect(isTemporaryDeploymentUrl('https://qrazora.com')).toBe(false);

    expect(buildPermanentRedirectUrl('Ab3xK9pQ', 'https://qrazora.com/')).toBe(
      'https://qrazora.com/r/Ab3xK9pQ'
    );
  });

  it('enforces sliding-window rate limits', () => {
    resetRateLimiterForTests();
    for (let i = 0; i < 3; i++) {
      expect(checkRateLimit('test-key', 3, 60_000).allowed).toBe(true);
    }
    expect(checkRateLimit('test-key', 3, 60_000).allowed).toBe(false);
  });

  it('signs and verifies admin session tokens and credentials', async () => {
    process.env.ADMIN_USERNAME = 'admin';
    process.env.ADMIN_PASSWORD = 'super-secret-password';
    process.env.ADMIN_SESSION_SECRET = '0123456789abcdef0123456789abcdef';

    expect(verifyAdminCredentials('admin', 'super-secret-password')).toBe(true);
    expect(verifyAdminCredentials('admin', 'wrong-password')).toBe(false);

    const token = await createSessionToken({ username: 'admin', ownerId: 'admin' });
    const session = await verifySessionToken(token);
    expect(session).toMatchObject({ username: 'admin', ownerId: 'admin', role: 'admin' });
    expect(await verifySessionToken('tampered.token.value')).toBeNull();
  });

  it('generates valid QR SVG via qrcode library', async () => {
    const svg = await QRCode.toString('https://qrazora.com/r/Ab3xK9pQ', {
      type: 'svg',
    });
    expect(svg).toContain('<svg');
    expect(svg).toContain('</svg>');
  });
});

describe('Qrazora Dynamic QR Engine (MongoDB Integration)', () => {
  let mongoServer: MongoMemoryServer;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    await QrCode.deleteMany({});
    await ScanEvent.deleteMany({});
  });

  it('creates, resolves, tracks scans, edits destination, pauses/resumes, enforces ownership, and deletes', async () => {
    // 1. Create
    const created = await createQrCode(
      {
        title: 'Founder Visiting Card',
        destinationUrl: 'https://example.com/v1',
      },
      'admin'
    );
    expect(created.shortCode).toHaveLength(8);
    expect(created.status).toBe('active');
    expect(created.scanCount).toBe(0);

    // 2. Resolve & track scan
    const res1 = await resolveAndTrackRedirect(created.shortCode, {
      userAgent: 'Vitest-Scanner/1.0',
      ip: '203.0.113.10',
    });
    expect(res1).toMatchObject({
      status: 'active',
      destinationUrl: 'https://example.com/v1',
    });

    const afterScan = await getQrCodeById(created.id, 'admin');
    expect(afterScan?.scanCount).toBe(1);
    expect(await ScanEvent.countDocuments({ qrCodeId: created.id })).toBe(1);

    // 3. Edit destination without changing shortCode
    const edited = await updateQrCode(created.id, 'admin', {
      destinationUrl: 'https://example.com/v2',
    });
    expect(edited?.shortCode).toBe(created.shortCode);
    expect(edited?.destinationUrl).toBe('https://example.com/v2');

    const res2 = await resolveAndTrackRedirect(created.shortCode, {});
    expect(res2).toMatchObject({
      status: 'active',
      destinationUrl: 'https://example.com/v2',
    });

    // 4. Pause & Resume
    await updateQrCode(created.id, 'admin', { status: 'paused' });
    const pausedRes = await resolveAndTrackRedirect(created.shortCode, {});
    expect(pausedRes.status).toBe('paused');

    await updateQrCode(created.id, 'admin', { status: 'active' });
    const resumedRes = await resolveAndTrackRedirect(created.shortCode, {});
    expect(resumedRes).toMatchObject({
      status: 'active',
      destinationUrl: 'https://example.com/v2',
    });

    // 5. Ownership isolation
    expect(await getQrCodeById(created.id, 'other-user')).toBeNull();
    expect(await listQrCodes('other-user')).toHaveLength(0);
    expect(
      await updateQrCode(created.id, 'other-user', { title: 'Hijack' })
    ).toBeNull();
    expect(await deleteQrCode(created.id, 'other-user')).toBe(false);

    // 6. Delete + cleanup ScanEvents
    expect(await deleteQrCode(created.id, 'admin')).toBe(true);
    expect(await ScanEvent.countDocuments({ qrCodeId: created.id })).toBe(0);
    expect(await resolveAndTrackRedirect(created.shortCode, {})).toEqual({
      status: 'not_found',
    });
  });

  it('returns plain JSON-serializable style and payload objects in QrCodeDTO for RSC safety', async () => {
    const created = await createQrCode(
      {
        title: 'Plain DTO Check',
        qrType: 'url',
        qrMode: 'dynamic',
        destinationUrl: 'https://example.com/rsc-safe',
      },
      'admin'
    );

    const fetched = await getQrCodeById(created.id, 'admin');
    expect(fetched).not.toBeNull();
    expect(Object.getPrototypeOf(fetched!.style)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(fetched!.payload)).toBe(Object.prototype);
    expect('$__' in (fetched!.style as unknown as Record<string, unknown>)).toBe(false);
    expect('toObject' in (fetched!.style as unknown as Record<string, unknown>)).toBe(false);
  });
});
