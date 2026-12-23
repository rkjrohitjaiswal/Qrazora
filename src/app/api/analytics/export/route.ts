import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db';
import { getPlanQuota } from '@/lib/entitlements';
import { exportAnalyticsCsv, parseAnalyticsDateRange } from '@/lib/analytics-service';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:analytics:export:${ip}`, 20, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  const quota = getPlanQuota(auth.session.planId);
  if (!quota.allowCsvExport) {
    return NextResponse.json(
      {
        error: 'CSV analytics export requires a Starter, Pro, or Business plan.',
        code: 'PLAN_FEATURE_LOCKED',
      },
      { status: 403 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const range = parseAnalyticsDateRange({
    range: sp.get('range'),
    from: sp.get('from'),
    to: sp.get('to'),
    maxRetentionDays: quota.analyticsRetentionDays,
  });

  try {
    await connectToDatabase();
    const csv = await exportAnalyticsCsv(
      auth.session.ownerId,
      range,
      sp.get('qrId')
    );
    if (csv === null) {
      return NextResponse.json({ error: 'Invalid QR filter.' }, { status: 400 });
    }

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="qrazora-analytics-${range.startKey}-to-${range.endKey}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    logError({ environment: 'server', location: 'GET /api/analytics/export', error: err });
    return NextResponse.json({ error: 'Unable to export analytics.' }, { status: 503 });
  }
}
