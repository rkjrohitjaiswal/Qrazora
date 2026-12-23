import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import {
  createRazorpayOrder,
  createStripeCheckoutSession,
} from '@/lib/billing-providers';
import { getPlanQuota, getServerPlanAmountMinor } from '@/lib/entitlements';
import { connectToDatabase } from '@/lib/db';
import { CheckoutOrder } from '@/models/CheckoutOrder';
import { verifySameOrigin } from '@/lib/csrf';
import { getCanonicalAppUrl } from '@/lib/env';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { checkoutSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:billing:checkout:${ip}`, 20, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  if (auth.session.userId === 'admin') {
    return NextResponse.json(
      { error: 'Administrator accounts already have Business entitlements.' },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = checkoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid checkout request.' },
      { status: 400 }
    );
  }

  const { planId, billingInterval, provider } = parsed.data;
  const plan = getPlanQuota(planId);
  const currency = provider === 'razorpay' ? 'INR' : 'USD';
  const amountMinor = getServerPlanAmountMinor(planId, billingInterval, currency);

  try {
    if (provider === 'stripe') {
      const base = (getCanonicalAppUrl() || request.nextUrl.origin).replace(/\/+$/, '');
      const result = await createStripeCheckoutSession({
        userId: auth.session.userId,
        email: auth.session.email ?? '',
        planId,
        planLabel: plan.label,
        interval: billingInterval,
        amountMinor,
        successUrl: `${base}/dashboard/billing?checkout=success`,
        cancelUrl: `${base}/dashboard/billing?checkout=canceled`,
      });

      if (!result.configured) {
        return NextResponse.json(
          { error: result.reason, code: 'PROVIDER_NOT_CONFIGURED' },
          { status: 503 }
        );
      }

      await connectToDatabase();
      await CheckoutOrder.create({
        orderId: result.sessionId,
        userId: auth.session.userId,
        planId,
        billingInterval,
        currency: 'USD',
        amountMinor,
        provider: 'stripe',
        status: 'pending',
        expiresAt: new Date(Date.now() + 30 * 60_000),
      });

      return NextResponse.json({ provider: 'stripe', ...result });
    }

    const rzpResult = await createRazorpayOrder({
      userId: auth.session.userId,
      planId,
      interval: billingInterval,
      amountMinor,
      currency: 'INR',
    });

    if (!rzpResult.configured) {
      return NextResponse.json(
        { error: rzpResult.reason, code: 'PROVIDER_NOT_CONFIGURED' },
        { status: 503 }
      );
    }

    await connectToDatabase();
    await CheckoutOrder.create({
      orderId: rzpResult.orderId,
      userId: auth.session.userId,
      planId,
      billingInterval,
      currency: 'INR',
      amountMinor: rzpResult.amountMinor,
      provider: 'razorpay',
      status: 'pending',
      expiresAt: new Date(Date.now() + 30 * 60_000),
    });

    return NextResponse.json({ provider: 'razorpay', ...rzpResult });
  } catch (err) {
    logError({ environment: 'server', location: 'POST /api/billing/checkout', error: err });
    return NextResponse.json(
      { error: 'Unable to initiate checkout right now.' },
      { status: 503 }
    );
  }
}
