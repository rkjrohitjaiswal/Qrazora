import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db';
import { createQrCode, listQrCodes } from '@/lib/qr-service';
import { createQrSchema } from '@/lib/validation';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rate = checkRateLimit(`api:qr:list:${ip}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    await connectToDatabase();
    const items = await listQrCodes(auth.session.ownerId);
    return NextResponse.json({ items });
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
  const ip = getClientIp(request.headers);
  const rate = checkRateLimit(`api:qr:create:${ip}`, 30, 60_000);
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

  const parsed = createQrSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Validation failed.' },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();
    const item = await createQrCode(parsed.data, auth.session.ownerId);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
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
