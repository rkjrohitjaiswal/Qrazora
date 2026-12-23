import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import { cancelUserSubscription } from '@/lib/billing-service';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { cancelSubscriptionSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:billing:cancel:${ip}`, 15, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = cancelSubscriptionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  try {
    await connectToDatabase();
    const result = await cancelUserSubscription(
      auth.session.userId,
      parsed.data.immediate
    );
    return NextResponse.json(result);
  } catch (err) {
    logError({ environment: 'server', location: 'POST /api/billing/cancel', error: err });
    return NextResponse.json({ error: 'Unable to cancel subscription.' }, { status: 503 });
  }
}
