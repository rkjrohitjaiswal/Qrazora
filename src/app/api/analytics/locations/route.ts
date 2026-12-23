import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db';
import { getPlanQuota } from '@/lib/entitlements';
import { getAnalyticsLocations, parseAnalyticsDateRange } from '@/lib/analytics-service';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:analytics:locations:${ip}`, 60, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = request.nextUrl.searchParams;
  const quota = getPlanQuota(auth.session.planId);
  const range = parseAnalyticsDateRange({
    range: sp.get('range'),
    from: sp.get('from'),
    to: sp.get('to'),
    maxRetentionDays: quota.analyticsRetentionDays,
  });

  try {
    await connectToDatabase();
    const locations = await getAnalyticsLocations(
      auth.session.ownerId,
      range,
      sp.get('qrId')
    );
    return NextResponse.json(locations);
  } catch (err) {
    logError({ environment: 'server', location: 'GET /api/analytics/locations', error: err });
    return NextResponse.json({ error: 'Unable to load location analytics.' }, { status: 503 });
  }
}
