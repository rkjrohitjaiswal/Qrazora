import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import { getBillingStatus } from '@/lib/billing-service';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:billing:status:${ip}`, 60, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    await connectToDatabase();
    const status = await getBillingStatus(
      auth.session.userId,
      auth.session.ownerId,
      auth.session.planId
    );
    return NextResponse.json(status);
  } catch (err) {
    logError({ environment: 'server', location: 'GET /api/billing/status', error: err });
    return NextResponse.json({ error: 'Unable to load billing status.' }, { status: 503 });
  }
}
