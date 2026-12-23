import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db';
import { getPlanQuota } from '@/lib/entitlements';
import { getAnalyticsDevices, parseAnalyticsDateRange } from '@/lib/analytics-service';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:analytics:devices:${ip}`, 60, 60_000)).allowed) {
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
    const devices = await getAnalyticsDevices(
      auth.session.ownerId,
      range,
      sp.get('qrId')
    );
    return NextResponse.json(devices);
  } catch (err) {
    logError({ environment: 'server', location: 'GET /api/analytics/devices', error: err });
    return NextResponse.json({ error: 'Unable to load device analytics.' }, { status: 503 });
  }
}
