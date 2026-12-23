import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { checkQrCreationQuota, getPlanQuota } from '@/lib/entitlements';
import { getPlatformSettings } from '@/lib/platform-settings';
import { createQrCode, queryQrCodes } from '@/lib/qr-service';
import { createQrSchema } from '@/lib/validation';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`api:qr:list:${ip}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = request.nextUrl.searchParams;
  const q = sp.get('q') ?? undefined;
  const statusParam = sp.get('status');
  const status =
    statusParam === 'active' || statusParam === 'paused' ? statusParam : 'all';
  const qrType = sp.get('qrType') ?? 'all';
  const folderId = sp.get('folderId') ?? 'all';
  const page = Number(sp.get('page') ?? '1') || 1;
  const limit = Number(sp.get('limit') ?? '12') || 12;

  try {
    await connectToDatabase();
    const result = await queryQrCodes(auth.session.ownerId, {
      q,
      status,
      qrType,
      folderId,
      page,
      limit,
    });
    const quota = getPlanQuota(auth.session.planId);

    return NextResponse.json({
      items: result.items,
      pagination: {
        page: result.page,
        limit: result.limit,
        totalFiltered: result.totalFiltered,
        totalPages: result.totalPages,
      },
      stats: result.stats,
      quota,
    });
  } catch (err) {
    logError({
      environment: 'server',
      location: 'GET /api/qr',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to load QR codes. Database unavailable.' },
      { status: 503 }
    );
  }
}

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`api:qr:create:${ip}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = createQrSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Validation failed.' },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();

    if (auth.session.role !== 'admin') {
      const settings = await getPlatformSettings();
      if (!settings.allowedQrTypes.includes(parsed.data.qrType)) {
        return NextResponse.json(
          { error: `QR type '${parsed.data.qrType}' is currently disabled by platform policy.` },
          { status: 403 }
        );
      }
      if (auth.session.planId === 'free') {
        const freeQuotaCheck = await checkQrCreationQuota(auth.session.ownerId, 'free');
        if (freeQuotaCheck.currentCount >= settings.freePlanMaxQrs) {
          return NextResponse.json(
            {
              error: `Plan limit reached (${freeQuotaCheck.currentCount}/${settings.freePlanMaxQrs} dynamic QR codes).`,
              code: 'PLAN_QUOTA_EXCEEDED',
            },
            { status: 403 }
          );
        }
      }
    }

    const quotaCheck = await checkQrCreationQuota(
      auth.session.ownerId,
      auth.session.planId
    );
    if (!quotaCheck.allowed) {
      return NextResponse.json(
        {
          error: `Plan limit reached (${quotaCheck.currentCount}/${quotaCheck.limit} dynamic QR codes).`,
          code: 'PLAN_QUOTA_EXCEEDED',
        },
        { status: 403 }
      );
    }

    const usesAdvancedControls =
      Boolean(parsed.data.expiresAt) ||
      parsed.data.maxScans !== null && parsed.data.maxScans !== undefined ||
      Boolean(parsed.data.password);
    if (usesAdvancedControls && !getPlanQuota(auth.session.planId).allowAdvancedControls) {
      return NextResponse.json(
        {
          error: 'Expiration, scan limits, and password protection require a Starter, Pro, or Business plan.',
          code: 'PLAN_FEATURE_LOCKED',
        },
        { status: 403 }
      );
    }

    const item = await createQrCode(parsed.data, auth.session.ownerId);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('VALIDATION:')) {
      return NextResponse.json(
        { error: err.message.slice('VALIDATION:'.length) },
        { status: 400 }
      );
    }
    if (err instanceof Error && err.message === 'Selected folder was not found.') {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }

    logError({
      environment: 'server',
      location: 'POST /api/qr',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to create QR code. Database unavailable.' },
      { status: 503 }
    );
  }
}
