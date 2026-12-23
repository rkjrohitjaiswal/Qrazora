import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db';
import { getPlanQuota } from '@/lib/entitlements';
import { getQrAnalyticsDetail, parseAnalyticsDateRange } from '@/lib/analytics-service';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { logError } from '@/lib/error-logger';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:analytics:qr:${ip}`, 60, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const sp = request.nextUrl.searchParams;
  const quota = getPlanQuota(auth.session.planId);
  const range = parseAnalyticsDateRange({
    range: sp.get('range'),
    from: sp.get('from'),
    to: sp.get('to'),
    maxRetentionDays: quota.analyticsRetentionDays,
  });
  const page = Number(sp.get('page') ?? '1') || 1;
  const limit = Number(sp.get('limit') ?? '20') || 20;

  try {
    await connectToDatabase();
    const detail = await getQrAnalyticsDetail(
      id,
      auth.session.ownerId,
      range,
      page,
      limit
    );
    if (!detail) {
      return NextResponse.json({ error: 'QR code not found.' }, { status: 404 });
    }
    return NextResponse.json({
      ...detail,
      range: { startKey: range.startKey, endKey: range.endKey, days: range.days },
    });
  } catch (err) {
    logError({ environment: 'server', location: 'GET /api/analytics/qr/[id]', error: err });
    return NextResponse.json({ error: 'Unable to load QR analytics.' }, { status: 503 });
  }
}
