import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { listAdminUsers } from '@/lib/admin-service';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:admin:users:${ip}`, 60, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = request.nextUrl.searchParams;
  try {
    await connectToDatabase();
    const result = await listAdminUsers({
      q: sp.get('q') ?? undefined,
      status: sp.get('status') ?? undefined,
      role: sp.get('role') ?? undefined,
      verified: sp.get('verified') ?? undefined,
      page: Number(sp.get('page') ?? '1') || 1,
      limit: Number(sp.get('limit') ?? '20') || 20,
    });
    return NextResponse.json(result);
  } catch (err) {
    logError({ environment: 'server', location: 'GET /api/admin/users', error: err });
    return NextResponse.json({ error: 'Unable to load users.' }, { status: 503 });
  }
}
