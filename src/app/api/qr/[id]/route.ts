import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db';
import { deleteQrCode, getQrCodeById, updateQrCode } from '@/lib/qr-service';
import { updateQrSchema } from '@/lib/validation';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(request.headers);
  const rate = checkRateLimit(`api:qr:get:${ip}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireAdminApi();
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
  const ip = getClientIp(request.headers);
  const rate = checkRateLimit(`api:qr:update:${ip}`, 40, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireAdminApi();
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
    await connectToDatabase();
    const updated = await updateQrCode(id, auth.session.ownerId, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: 'QR code not found.' }, { status: 404 });
    }
    return NextResponse.json({ item: updated });
  } catch (err) {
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
  const ip = getClientIp(request.headers);
  const rate = checkRateLimit(`api:qr:delete:${ip}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireAdminApi();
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
