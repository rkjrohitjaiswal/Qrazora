import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db';
import {
  getPlatformAdminAnalytics,
  parseAnalyticsDateRange,
} from '@/lib/analytics-service';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:admin:analytics:${ip}`, 60, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = request.nextUrl.searchParams;
  const range = parseAnalyticsDateRange({
    range: sp.get('range'),
    from: sp.get('from'),
    to: sp.get('to'),
    maxRetentionDays: 1095,
  });

  try {
    await connectToDatabase();
    const data = await getPlatformAdminAnalytics(range);
    return NextResponse.json({
      ...data,
      range: { startKey: range.startKey, endKey: range.endKey, days: range.days },
    });
  } catch (err) {
    logError({ environment: 'server', location: 'GET /api/admin/analytics', error: err });
    return NextResponse.json({ error: 'Unable to load platform analytics.' }, { status: 503 });
  }
}
