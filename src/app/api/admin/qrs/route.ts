import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { listAdminQrs } from '@/lib/admin-service';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:admin:qrs:${ip}`, 60, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = request.nextUrl.searchParams;
  try {
    await connectToDatabase();
    const result = await listAdminQrs({
      q: sp.get('q') ?? undefined,
      ownerId: sp.get('ownerId') ?? undefined,
      qrType: sp.get('qrType') ?? undefined,
      status: sp.get('status') ?? undefined,
      page: Number(sp.get('page') ?? '1') || 1,
      limit: Number(sp.get('limit') ?? '20') || 20,
    });
    return NextResponse.json(result);
  } catch (err) {
    logError({ environment: 'server', location: 'GET /api/admin/qrs', error: err });
    return NextResponse.json({ error: 'Unable to load QR codes.' }, { status: 503 });
  }
}
