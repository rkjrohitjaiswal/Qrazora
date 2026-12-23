import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { bulkUpdateQrCodes } from '@/lib/qr-service';
import { bulkQrSchema } from '@/lib/validation';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  const rate = await checkDistributedRateLimit(`api:qr:bulk:${ip}`, 20, 60_000);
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

  const parsed = bulkQrSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid bulk action payload.' },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();
    const result = await bulkUpdateQrCodes(
      auth.session.ownerId,
      parsed.data.ids,
      parsed.data.action,
      parsed.data.folderId
    );
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof Error && err.message === 'Selected folder was not found.') {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    logError({
      environment: 'server',
      location: 'POST /api/qr/bulk',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to complete bulk operation.' },
      { status: 503 }
    );
  }
}
