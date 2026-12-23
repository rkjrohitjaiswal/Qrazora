import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { getPlanQuota } from '@/lib/entitlements';
import { deleteQrCode, getQrCodeById, updateQrCode } from '@/lib/qr-service';
import { updateQrSchema } from '@/lib/validation';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`api:qr:get:${ip}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  try {
    await connectToDatabase();
    const item = await getQrCodeById(id, auth.session.ownerId);
    if (!item) {
      return NextResponse.json({ error: 'QR code not found.' }, { status: 404 });
    }
    return NextResponse.json({ item });
  } catch (err) {
    if (err instanceof Error && err.message === 'Selected folder was not found.') {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    logError({
      environment: 'server',
      location: 'GET /api/qr/[id]',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to fetch QR code. Database unavailable.' },
      { status: 503 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`api:qr:update:${ip}`, 40, 60_000);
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

  const parsed = updateQrSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Validation failed.' },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  try {
    const usesAdvancedControls =
      Boolean(parsed.data.expiresAt) ||
      (parsed.data.maxScans !== null && parsed.data.maxScans !== undefined) ||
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

    await connectToDatabase();
    const updated = await updateQrCode(id, auth.session.ownerId, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: 'QR code not found.' }, { status: 404 });
    }
    return NextResponse.json({ item: updated });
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
      location: 'PATCH /api/qr/[id]',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to update QR code. Database unavailable.' },
      { status: 503 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`api:qr:delete:${ip}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  try {
    await connectToDatabase();
    const deleted = await deleteQrCode(id, auth.session.ownerId);
    if (!deleted) {
      return NextResponse.json({ error: 'QR code not found.' }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    if (err instanceof Error && err.message === 'Selected folder was not found.') {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    logError({
      environment: 'server',
      location: 'DELETE /api/qr/[id]',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to delete QR code. Database unavailable.' },
      { status: 503 }
    );
  }
}
