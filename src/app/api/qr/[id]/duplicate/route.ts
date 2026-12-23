import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { checkQrCreationQuota } from '@/lib/entitlements';
import { duplicateQrCode } from '@/lib/qr-service';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`api:qr:duplicate:${ip}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;

  try {
    await connectToDatabase();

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

    const item = await duplicateQrCode(id, auth.session.ownerId);
    if (!item) {
      return NextResponse.json({ error: 'QR code not found.' }, { status: 404 });
    }

    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    logError({
      environment: 'server',
      location: 'POST /api/qr/[id]/duplicate',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to duplicate QR code.' },
      { status: 503 }
    );
  }
}
