import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { getAdminBillingOverview } from '@/lib/billing-service';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:admin:billing:${ip}`, 60, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    await connectToDatabase();
    const overview = await getAdminBillingOverview();
    return NextResponse.json(overview);
  } catch (err) {
    logError({ environment: 'server', location: 'GET /api/admin/billing', error: err });
    return NextResponse.json(
      { error: 'Unable to load admin billing overview.' },
      { status: 503 }
    );
  }
}
