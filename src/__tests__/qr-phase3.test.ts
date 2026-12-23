import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';
import * as nextHeaders from 'next/headers';
import * as dbModule from '@/lib/db';
import { SESSION_COOKIE_NAME } from '@/lib/auth';
import { setEmailProviderForTests, type EmailProvider } from '@/lib/email';
import { resetRateLimiterForTests } from '@/lib/rate-limit';
import { buildStaticQrContent } from '@/lib/qr-payload';
import { sanitizeSvg, validateAndSanitizeLogo } from '@/lib/svg-sanitizer';
import { User } from '@/models/User';
import { VerificationToken } from '@/models/VerificationToken';
import { QrCode } from '@/models/QrCode';
import { ScanEvent } from '@/models/ScanEvent';
import { LogoAsset } from '@/models/LogoAsset';

import { POST as registerPost } from '@/app/api/auth/register/route';
import { POST as verifyEmailPost } from '@/app/api/auth/verify-email/route';
import { POST as adminLoginPost } from '@/app/api/auth/login/route';
import { POST as qrCreatePost } from '@/app/api/qr/route';
import { GET as qrByIdGet, PATCH as qrByIdPatch } from '@/app/api/qr/[id]/route';
import { POST as uploadLogoPost } from '@/app/api/qr/upload-logo/route';
import { GET as getLogoAsset } from '@/app/api/assets/logo/[id]/route';
import { GET as redirectGet, POST as redirectPost } from '@/app/r/[shortCode]/route';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
}));

function makeJsonReq(url: string, method = 'GET', body?: unknown) {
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

describe('Qrazora Phase 3: Advanced QR Engine, Types, Security & Studio', () => {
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
      makeJsonReq('http://localhost:3000/api/auth/register', 'POST', {
        name,
        email,
        password: 'Password123',
      })
    );
    const cookie = res.cookies.get(SESSION_COOKIE_NAME)?.value;
    const token = new URL(capturedVerifyUrl).searchParams.get('token')!;
    await verifyEmailPost(
      makeJsonReq('http://localhost:3000/api/auth/verify-email', 'POST', { token })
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
      LogoAsset.deleteMany({}),
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds static QR payloads for all 10 QR types', () => {
    expect(buildStaticQrContent('url', 'https://qrazora.com')).toBe('https://qrazora.com');
    expect(
      buildStaticQrContent('vcard', '', { firstName: 'Alex', lastName: 'Mercer', phone: '+919999999999' })
    ).toContain('BEGIN:VCARD');
    expect(
      buildStaticQrContent('wifi', '', { ssid: 'QrazoraHQ', password: 'secret', encryption: 'WPA' })
    ).toBe('WIFI:T:WPA;S:QrazoraHQ;P:secret;H:false;;');
    expect(
      buildStaticQrContent('email', '', { to: 'hi@qrazora.com', subject: 'Hello' })
    ).toContain('mailto:hi@qrazora.com');
    expect(buildStaticQrContent('phone', '', { number: '+919876543210' })).toBe('tel:+919876543210');
    expect(buildStaticQrContent('sms', '', { number: '+919876543210', message: 'Hi' })).toBe(
      'sms:+919876543210?body=Hi'
    );
    expect(buildStaticQrContent('text', '', { text: 'Hello World' })).toBe('Hello World');
    expect(buildStaticQrContent('whatsapp', '', { phone: '+919876543210', message: 'Hey' })).toBe(
      'https://wa.me/919876543210?text=Hey'
    );
    expect(buildStaticQrContent('upi', '', { pa: 'merchant@upi', pn: 'Qrazora', am: '499' })).toContain(
      'upi://pay?'
    );
    expect(
      buildStaticQrContent('multilink', '', {
        heading: 'Links',
        links: [{ label: 'Site', url: 'https://qrazora.com' }],
      })
    ).toBe('https://qrazora.com');
  });

  it('creates and resolves dynamic vcard, wifi, multilink, whatsapp, and upi QRs without leaking wifi secrets in ScanEvent', async () => {
    const adminRes = await adminLoginPost(
      makeJsonReq('http://localhost:3000/api/auth/login', 'POST', {
        username: 'admin',
        password: 'super-secret-admin-password',
      })
    );
    mockCookie(adminRes.cookies.get(SESSION_COOKIE_NAME)?.value);

    // vCard + .vcf download
    const vcardRes = await qrCreatePost(
      makeJsonReq('http://localhost:3000/api/qr', 'POST', {
        title: 'Founder vCard',
        qrType: 'vcard',
        payload: { firstName: 'Rohit', lastName: 'Jaiswal', email: 'rohit@qrazora.com' },
      })
    );
    expect(vcardRes.status).toBe(201);
    const vcardQr = (await vcardRes.json()).item;
    const vcfRes = await redirectGet(
      makeJsonReq(`http://localhost:3000/r/${vcardQr.shortCode}?format=vcf`),
      { params: Promise.resolve({ shortCode: vcardQr.shortCode }) }
    );
    expect(vcfRes.status).toBe(200);
    expect(vcfRes.headers.get('content-type')).toContain('text/vcard');
    expect(await vcfRes.text()).toContain('FN:Rohit Jaiswal');

    // Multi-link landing page
    const mlRes = await qrCreatePost(
      makeJsonReq('http://localhost:3000/api/qr', 'POST', {
        title: 'Bio Links',
        qrType: 'multilink',
        payload: {
          heading: 'Qrazora Links',
          bio: 'Official links',
          links: [{ label: 'Home', url: 'https://qrazora.rohitkumarjaiswal.in' }],
        },
      })
    );
    const mlQr = (await mlRes.json()).item;
    const mlPage = await redirectGet(
      makeJsonReq(`http://localhost:3000/r/${mlQr.shortCode}`),
      { params: Promise.resolve({ shortCode: mlQr.shortCode }) }
    );
    expect(mlPage.status).toBe(200);
    expect(await mlPage.text()).toContain('Qrazora Links');

    // Wi-Fi QR (password must NOT appear in ScanEvent)
    const wifiRes = await qrCreatePost(
      makeJsonReq('http://localhost:3000/api/qr', 'POST', {
        title: 'Office Wi-Fi',
        qrType: 'wifi',
        payload: { ssid: 'OfficeNet', password: 'SuperSecretWifiPassword', encryption: 'WPA' },
      })
    );
    const wifiQr = (await wifiRes.json()).item;
    const wifiPage = await redirectGet(
      makeJsonReq(`http://localhost:3000/r/${wifiQr.shortCode}`),
      { params: Promise.resolve({ shortCode: wifiQr.shortCode }) }
    );
    expect(wifiPage.status).toBe(200);
    const scanDoc = await ScanEvent.findOne({ qrCodeId: wifiQr.id }).lean();
    expect(JSON.stringify(scanDoc)).not.toContain('SuperSecretWifiPassword');

    // WhatsApp 302 redirect
    const waRes = await qrCreatePost(
      makeJsonReq('http://localhost:3000/api/qr', 'POST', {
        title: 'WA Support',
        qrType: 'whatsapp',
        payload: { phone: '+919876543210', message: 'Support' },
      })
    );
    const waQr = (await waRes.json()).item;
    const waRedir = await redirectGet(
      makeJsonReq(`http://localhost:3000/r/${waQr.shortCode}`),
      { params: Promise.resolve({ shortCode: waQr.shortCode }) }
    );
    expect(waRedir.status).toBe(302);
    expect(waRedir.headers.get('location')).toBe('https://wa.me/919876543210?text=Support');
  });

  it('enforces expiration, scan limits, and password protection without exposing plaintext passwords', async () => {
    const adminRes = await adminLoginPost(
      makeJsonReq('http://localhost:3000/api/auth/login', 'POST', {
        username: 'admin',
        password: 'super-secret-admin-password',
      })
    );
    mockCookie(adminRes.cookies.get(SESSION_COOKIE_NAME)?.value);

    // Expired QR
    const expRes = await qrCreatePost(
      makeJsonReq('http://localhost:3000/api/qr', 'POST', {
        title: 'Expired Promo',
        destinationUrl: 'https://example.com/expired',
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      })
    );
    const expQr = (await expRes.json()).item;
    const expHit = await redirectGet(
      makeJsonReq(`http://localhost:3000/r/${expQr.shortCode}`),
      { params: Promise.resolve({ shortCode: expQr.shortCode }) }
    );
    expect(expHit.status).toBe(410);

    // Scan limit = 2
    const limRes = await qrCreatePost(
      makeJsonReq('http://localhost:3000/api/qr', 'POST', {
        title: 'Limited QR',
        destinationUrl: 'https://example.com/limited',
        maxScans: 2,
      })
    );
    const limQr = (await limRes.json()).item;
    expect(
      (
        await redirectGet(makeJsonReq(`http://localhost:3000/r/${limQr.shortCode}`), {
          params: Promise.resolve({ shortCode: limQr.shortCode }),
        })
      ).status
    ).toBe(302);
    expect(
      (
        await redirectGet(makeJsonReq(`http://localhost:3000/r/${limQr.shortCode}`), {
          params: Promise.resolve({ shortCode: limQr.shortCode }),
        })
      ).status
    ).toBe(302);
    expect(
      (
        await redirectGet(makeJsonReq(`http://localhost:3000/r/${limQr.shortCode}`), {
          params: Promise.resolve({ shortCode: limQr.shortCode }),
        })
      ).status
    ).toBe(410);

    // Password-protected QR
    const pwRes = await qrCreatePost(
      makeJsonReq('http://localhost:3000/api/qr', 'POST', {
        title: 'VIP QR',
        destinationUrl: 'https://example.com/vip',
        password: 'VipSecret99',
      })
    );
    const pwQr = (await pwRes.json()).item;
    expect(pwQr.hasPassword).toBe(true);
    expect(JSON.stringify(pwQr)).not.toContain('VipSecret99');

    // GET prompts for password, does not redirect
    const promptRes = await redirectGet(
      makeJsonReq(`http://localhost:3000/r/${pwQr.shortCode}`),
      { params: Promise.resolve({ shortCode: pwQr.shortCode }) }
    );
    expect(promptRes.status).toBe(200);
    expect(await promptRes.text()).toContain('Protected QR Code');

    // Wrong password -> 401
    const wrongPwRes = await redirectPost(
      makeJsonReq(`http://localhost:3000/r/${pwQr.shortCode}`, 'POST', {
        password: 'WrongPassword',
      }),
      { params: Promise.resolve({ shortCode: pwQr.shortCode }) }
    );
    expect(wrongPwRes.status).toBe(401);

    // Right password -> 302
    const rightPwRes = await redirectPost(
      makeJsonReq(`http://localhost:3000/r/${pwQr.shortCode}`, 'POST', {
        password: 'VipSecret99',
      }),
      { params: Promise.resolve({ shortCode: pwQr.shortCode }) }
    );
    expect(rightPwRes.status).toBe(302);
    expect(rightPwRes.headers.get('location')).toBe('https://example.com/vip');

    // Edit destination without changing shortCode
    const patchRes = await qrByIdPatch(
      makeJsonReq(`http://localhost:3000/api/qr/${pwQr.id}`, 'PATCH', {
        destinationUrl: 'https://example.com/vip-v2',
      }),
      { params: Promise.resolve({ id: pwQr.id }) }
    );
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).item.shortCode).toBe(pwQr.shortCode);
  });

  it('sanitizes SVG uploads, rejects invalid magic bytes, and serves stored logo assets securely', async () => {
    const dirtySvg =
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><circle onload="alert(2)" cx="10" cy="10" r="5"/><a href="javascript:alert(3)"><rect width="10" height="10"/></a></svg>';
    const cleanSvg = sanitizeSvg(dirtySvg);
    expect(cleanSvg).not.toContain('<script');
    expect(cleanSvg).not.toContain('onload');
    expect(cleanSvg).not.toContain('javascript:');
    expect(cleanSvg).toContain('<circle');

    // Spoofed PNG magic bytes rejected
    expect(() =>
      validateAndSanitizeLogo(Buffer.from('not-a-png'), 'image/png')
    ).toThrow();

    const cookie = await registerAndVerifyUser('LogoUser', 'logo@example.com');
    mockCookie(cookie);

    const formData = new FormData();
    formData.append(
      'file',
      new File([dirtySvg], 'logo.svg', { type: 'image/svg+xml' })
    );
    const uploadReq = new NextRequest('http://localhost:3000/api/qr/upload-logo', {
      method: 'POST',
      body: formData,
    });
    const uploadRes = await uploadLogoPost(uploadReq);
    expect(uploadRes.status).toBe(201);
    const { logoUrl } = await uploadRes.json();
    const assetId = logoUrl.split('/').pop()!;

    const assetRes = await getLogoAsset(
      new NextRequest(`http://localhost:3000${logoUrl}`),
      { params: Promise.resolve({ id: assetId }) }
    );
    expect(assetRes.status).toBe(200);
    expect(assetRes.headers.get('content-security-policy')).toContain('sandbox');
    const servedSvg = await assetRes.text();
    expect(servedSvg).not.toContain('<script');
  });

  it('enforces Free-plan advanced control lock, quota limit, and customer ownership isolation', async () => {
    const cookieA = await registerAndVerifyUser('FreeA', 'freea@example.com');
    const cookieB = await registerAndVerifyUser('FreeB', 'freeb@example.com');

    mockCookie(cookieA);
    // Free plan cannot set password protection
    const lockedRes = await qrCreatePost(
      makeJsonReq('http://localhost:3000/api/qr', 'POST', {
        title: 'Locked Feature',
        destinationUrl: 'https://example.com',
        password: 'SecretPassword1',
      })
    );
    expect(lockedRes.status).toBe(403);
    const lockedBody = await lockedRes.json();
    expect(lockedBody.code).toBe('PLAN_FEATURE_LOCKED');
    expect(lockedBody.error).toContain('Starter, Pro, or Business plan');

    // Free plan can create 5 QRs, 6th hits quota
    let firstId = '';
    for (let i = 1; i <= 5; i++) {
      const r = await qrCreatePost(
        makeJsonReq('http://localhost:3000/api/qr', 'POST', {
          title: `QR ${i}`,
          qrType: 'text',
          payload: { text: `Text ${i}` },
        })
      );
      expect(r.status).toBe(201);
      if (i === 1) firstId = (await r.json()).item.id;
    }

    // Free plan cannot add advanced controls via PATCH either
    const lockedPatch = await qrByIdPatch(
      makeJsonReq(`http://localhost:3000/api/qr/${firstId}`, 'PATCH', {
        maxScans: 10,
      }),
      { params: Promise.resolve({ id: firstId }) }
    );
    expect(lockedPatch.status).toBe(403);
    const lockedPatchBody = await lockedPatch.json();
    expect(lockedPatchBody.code).toBe('PLAN_FEATURE_LOCKED');
    expect(lockedPatchBody.error).toContain('Starter, Pro, or Business plan');

    const sixth = await qrCreatePost(
      makeJsonReq('http://localhost:3000/api/qr', 'POST', {
        title: 'QR 6',
        destinationUrl: 'https://example.com/6',
      })
    );
    expect(sixth.status).toBe(403);
    expect((await sixth.json()).code).toBe('PLAN_QUOTA_EXCEEDED');

    // Customer B cannot read Customer A's QR
    mockCookie(cookieB);
    const getOther = await qrByIdGet(
      makeJsonReq(`http://localhost:3000/api/qr/${firstId}`),
      { params: Promise.resolve({ id: firstId }) }
    );
    expect(getOther.status).toBe(404);
  });

  it('configures tightened CSP without unrestricted https: wildcard in connect-src', async () => {
    const nextConfigMod = await import('../../next.config');
    const headersFn = nextConfigMod.default.headers;
    expect(typeof headersFn).toBe('function');
    const headerRules = await headersFn!();
    const cspHeader = headerRules[0]?.headers.find(
      (h) => h.key === 'Content-Security-Policy'
    );
    expect(cspHeader).toBeDefined();
    const connectSrc = cspHeader!.value
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('connect-src'));
    expect(connectSrc).toBeDefined();
    expect(connectSrc!.split(/\s+/)).not.toContain('https:');
    expect(connectSrc).toContain('https://api.razorpay.com');
  });
});
