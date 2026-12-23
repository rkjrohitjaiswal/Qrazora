import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { listAdminSubscriptions } from '@/lib/admin-service';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:admin:subs:${ip}`, 60, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = request.nextUrl.searchParams;
  try {
    await connectToDatabase();
    const result = await listAdminSubscriptions({
      status: sp.get('status') ?? undefined,
      planId: sp.get('planId') ?? undefined,
      provider: sp.get('provider') ?? undefined,
      page: Number(sp.get('page') ?? '1') || 1,
      limit: Number(sp.get('limit') ?? '20') || 20,
    });
    return NextResponse.json(result);
  } catch (err) {
    logError({ environment: 'server', location: 'GET /api/admin/subscriptions', error: err });
    return NextResponse.json({ error: 'Unable to load subscriptions.' }, { status: 503 });
  }
}
