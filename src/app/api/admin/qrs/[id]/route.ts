import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { moderateAdminQr } from '@/lib/admin-service';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';

const moderateSchema = z.object({
  status: z.enum(['active', 'paused']),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:admin:qr:patch:${ip}`, 30, 60_000)).allowed) {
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

  const parsed = moderateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid status.' }, { status: 400 });
  }

  const { id } = await context.params;
  try {
    await connectToDatabase();
    const item = await moderateAdminQr(auth.session.userId, id, parsed.data.status, ip);
    if (!item) {
      return NextResponse.json({ error: 'QR code not found.' }, { status: 404 });
    }
    return NextResponse.json({ item });
  } catch (err) {
    logError({ environment: 'server', location: 'PATCH /api/admin/qrs/[id]', error: err });
    return NextResponse.json({ error: 'Unable to update QR code.' }, { status: 503 });
  }
}
