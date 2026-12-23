import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAuthApi } from '@/lib/auth';
import { verifyRazorpayPaymentSignature } from '@/lib/billing-providers';
import { activateVerifiedSubscription } from '@/lib/billing-service';
import { verifySameOrigin } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';
import { checkDistributedRateLimit, getClientIp } from '@/lib/rate-limit';
import { razorpayVerifySchema } from '@/lib/validation';
import { CheckoutOrder } from '@/models/CheckoutOrder';

export async function POST(request: NextRequest) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request.headers);
  if (!(await checkDistributedRateLimit(`api:billing:rzp-verify:${ip}`, 20, 60_000)).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const auth = await requireVerifiedAuthApi();
  if (auth.errorResponse) return auth.errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = razorpayVerifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid verification payload.' },
      { status: 400 }
    );
  }

  const { orderId, paymentId, signature } = parsed.data;

  // Cryptographically verify Razorpay payment signature
  const valid = verifyRazorpayPaymentSignature({
    orderId,
    paymentId,
    signature,
  });
  if (!valid) {
    return NextResponse.json(
      { error: 'Invalid payment signature.' },
      { status: 400 }
    );
  }

  try {
    await connectToDatabase();

    // Atomically claim the server-created CheckoutOrder bound to this user
    const now = new Date();
    const order = await CheckoutOrder.findOneAndUpdate(
      {
        orderId,
        userId: auth.session.userId,
        provider: 'razorpay',
        status: 'pending',
        expiresAt: { $gt: now },
      },
      { $set: { status: 'consumed', verifiedAt: now } },
      { returnDocument: 'before' }
    ).exec();

    if (!order) {
      return NextResponse.json(
        { error: 'Checkout order not found, expired, or already used.' },
        { status: 400 }
      );
    }

    try {
      const result = await activateVerifiedSubscription({
        userId: auth.session.userId,
        planId: order.planId,
        billingInterval: order.billingInterval,
        provider: 'razorpay',
        providerSubscriptionId: order.orderId,
        providerPaymentId: paymentId,
        providerOrderId: order.orderId,
        currency: order.currency,
        amountMinor: order.amountMinor,
      });

      return NextResponse.json({ verified: true, ...result });
    } catch (err) {
      // Revert order claim on transient activation failure so legitimate retries succeed
      await CheckoutOrder.updateOne(
        { _id: order._id, status: 'consumed' },
        { $set: { status: 'pending', verifiedAt: null } }
      ).exec();
      throw err;
    }
  } catch (err) {
    logError({
      environment: 'server',
      location: 'POST /api/billing/razorpay/verify',
      error: err,
    });
    return NextResponse.json(
      { error: 'Unable to activate subscription.' },
      { status: 503 }
    );
  }
}
