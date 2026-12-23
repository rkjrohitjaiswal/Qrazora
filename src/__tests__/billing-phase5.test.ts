import { createHmac } from 'crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';
import * as nextHeaders from 'next/headers';
import * as dbModule from '@/lib/db';
import { SESSION_COOKIE_NAME } from '@/lib/auth';
import { setEmailProviderForTests, type EmailProvider } from '@/lib/email';
import { resetRateLimiterForTests } from '@/lib/rate-limit';
import {
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  verifyStripeWebhookSignature,
} from '@/lib/billing-providers';
import {
  activateVerifiedSubscription,
  generateInvoiceNumber,
  processRazorpayWebhook,
  processStripeWebhook,
  syncUserSubscriptionExpiry,
} from '@/lib/billing-service';
import {
  checkMonthlyScanQuota,
  getPlanQuota,
  getServerPlanAmountMinor,
  listAllPlans,
} from '@/lib/entitlements';
import { toUtcDateKey } from '@/lib/analytics-parser';
import { User } from '@/models/User';
import { VerificationToken } from '@/models/VerificationToken';
import { CheckoutOrder } from '@/models/CheckoutOrder';
import { Subscription } from '@/models/Subscription';
import { PaymentTransaction } from '@/models/PaymentTransaction';
import { WebhookEvent } from '@/models/WebhookEvent';
import { ScanDailyStat } from '@/models/ScanDailyStat';
import { QrCode } from '@/models/QrCode';

import { POST as registerPost } from '@/app/api/auth/register/route';
import { POST as verifyEmailPost } from '@/app/api/auth/verify-email/route';
import { POST as adminLoginPost } from '@/app/api/auth/login/route';
import { GET as billingStatusGet } from '@/app/api/billing/status/route';
import { POST as checkoutPost } from '@/app/api/billing/checkout/route';
import { POST as razorpayVerifyPost } from '@/app/api/billing/razorpay/verify/route';
import { POST as cancelPost } from '@/app/api/billing/cancel/route';
import { GET as adminBillingGet } from '@/app/api/admin/billing/route';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
}));

function makeReq(url: string, method = 'GET', body?: unknown) {
  return new NextRequest(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

function mockCookie(value: string | undefined) {
  vi.mocked(nextHeaders.cookies).mockResolvedValue({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && value ? { name, value } : undefined,
  } as unknown as Awaited<ReturnType<typeof nextHeaders.cookies>>);
}

describe('Qrazora Phase 5: Subscriptions, Billing & Payment Security', () => {
  let mongoServer: MongoMemoryServer;
  let capturedVerifyUrl = '';

  const testEmailProvider: EmailProvider = {
    name: 'test-capture',
    async sendVerificationEmail(payload) {
      capturedVerifyUrl = payload.verificationUrl;
      return { sent: true, provider: 'test-capture' };
    },
    async sendPasswordResetEmail() {
      return { sent: true, provider: 'test-capture' };
    },
  };

  async function registerAndVerifyUser(name: string, email: string) {
    const res = await registerPost(
      makeReq('http://localhost:3000/api/auth/register', 'POST', {
        name,
        email,
        password: 'Password123',
      })
    );
    const cookie = res.cookies.get(SESSION_COOKIE_NAME)?.value!;
    const token = new URL(capturedVerifyUrl).searchParams.get('token')!;
    await verifyEmailPost(
      makeReq('http://localhost:3000/api/auth/verify-email', 'POST', { token })
    );
    const user = await User.findOne({ email }).lean().exec();
    return { cookie, userId: String(user!._id) };
  }

  beforeAll(async () => {
    process.env.ADMIN_USERNAME = 'admin';
    process.env.ADMIN_PASSWORD = 'super-secret-admin-password';
    process.env.ADMIN_SESSION_SECRET = '0123456789abcdef0123456789abcdef';
    process.env.NEXT_PUBLIC_APP_URL = 'https://qrazora.rohitkumarjaiswal.in';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret_123456';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'rzp_wh_secret_123456';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_123456';

    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  });

  afterAll(async () => {
    setEmailProviderForTests(null);
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    resetRateLimiterForTests();
    capturedVerifyUrl = '';
    setEmailProviderForTests(testEmailProvider);
    vi.spyOn(dbModule, 'connectToDatabase').mockResolvedValue(mongoose);

    await Promise.all([
      User.deleteMany({}),
      VerificationToken.deleteMany({}),
      CheckoutOrder.deleteMany({}),
      Subscription.deleteMany({}),
      PaymentTransaction.deleteMany({}),
      WebhookEvent.deleteMany({}),
      ScanDailyStat.deleteMany({}),
      QrCode.deleteMany({}),
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defines 4-tier plan entitlements and checks monthly scan quotas', async () => {
    const plans = listAllPlans();
    expect(plans.map((p) => p.planId)).toEqual(['free', 'starter', 'pro', 'business']);
    expect(getPlanQuota('starter').maxQrCodes).toBe(25);
    expect(getPlanQuota('pro').maxMonthlyScans).toBe(50_000);

    const qrId = new mongoose.Types.ObjectId();
    await ScanDailyStat.create({
      qrCodeId: qrId,
      ownerId: 'user-scan-test',
      date: toUtcDateKey(new Date()),
      totalScans: 1000,
      uniqueVisitors: 500,
    });

    const freeQuota = await checkMonthlyScanQuota('user-scan-test', 'free');
    expect(freeQuota.allowed).toBe(false);
    const starterQuota = await checkMonthlyScanQuota('user-scan-test', 'starter');
    expect(starterQuota.allowed).toBe(true);
  });

  it('verifies Stripe and Razorpay cryptographic signatures and rejects tampered/stale payloads', () => {
    const body = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
    const nowTs = Math.floor(Date.now() / 1000);
    const validStripeSig = createHmac('sha256', 'whsec_test_123456')
      .update(`${nowTs}.${body}`)
      .digest('hex');

    expect(
      verifyStripeWebhookSignature(body, `t=${nowTs},v1=${validStripeSig}`, 'whsec_test_123456')
    ).toBe(true);
    expect(
      verifyStripeWebhookSignature(body, `t=${nowTs},v1=deadbeef`, 'whsec_test_123456')
    ).toBe(false);
    expect(
      verifyStripeWebhookSignature(body, `t=${nowTs - 600},v1=${validStripeSig}`, 'whsec_test_123456')
    ).toBe(false);

    const validRzpWh = createHmac('sha256', 'rzp_wh_secret_123456')
      .update(body)
      .digest('hex');
    expect(verifyRazorpayWebhookSignature(body, validRzpWh, 'rzp_wh_secret_123456')).toBe(true);
    expect(verifyRazorpayWebhookSignature(body, 'tampered', 'rzp_wh_secret_123456')).toBe(false);

    const validPaySig = createHmac('sha256', 'rzp_test_secret_123456')
      .update('order_123|pay_456')
      .digest('hex');
    expect(
      verifyRazorpayPaymentSignature({
        orderId: 'order_123',
        paymentId: 'pay_456',
        signature: validPaySig,
        secret: 'rzp_test_secret_123456',
      })
    ).toBe(true);
  });

  it('processes webhooks idempotently, rejects mismatched amounts, handles failed payments, and supports cancellation', async () => {
    const { cookie, userId } = await registerAndVerifyUser('Alice', 'alice-bill@example.com');
    const { cookie: cookieB } = await registerAndVerifyUser('Bob', 'bob-bill@example.com');

    // Mismatched amount rejected
    await expect(
      activateVerifiedSubscription({
        userId,
        planId: 'pro',
        billingInterval: 'monthly',
        provider: 'stripe',
        providerSubscriptionId: 'sub_bad',
        providerPaymentId: 'pi_bad',
        currency: 'USD',
        amountMinor: 100, // Should be 599
      })
    ).rejects.toThrow('Payment amount mismatch');

    // Stripe webhook activation + idempotency
    const stripeBody = JSON.stringify({
      id: 'evt_stripe_pro_1',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_1',
          subscription: 'sub_stripe_1',
          payment_intent: 'pi_stripe_1',
          amount_total: 599,
          metadata: { userId, planId: 'pro', interval: 'monthly' },
        },
      },
    });
    const ts = Math.floor(Date.now() / 1000);
    const stripeSig = `t=${ts},v1=${createHmac('sha256', 'whsec_test_123456')
      .update(`${ts}.${stripeBody}`)
      .digest('hex')}`;

    const wh1 = await processStripeWebhook(stripeBody, stripeSig);
    expect(wh1).toEqual({ ok: true, status: 200, duplicate: false });
    const wh2 = await processStripeWebhook(stripeBody, stripeSig);
    expect(wh2).toEqual({ ok: true, status: 200, duplicate: true });

    expect((await User.findById(userId).lean())?.planId).toBe('pro');
    expect(await PaymentTransaction.countDocuments({ userId })).toBe(1);

    // Failed payment via Razorpay webhook for the exact older order/sub marks it past_due
    const rzpFailBody = JSON.stringify({
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: 'pay_fail_1',
            order_id: 'order_fail_1',
            subscription_id: 'sub_stripe_1',
            amount: 49900,
            error_description: 'Card declined',
            notes: { userId, planId: 'pro', interval: 'monthly' },
          },
        },
      },
    });
    const rzpFailSig = createHmac('sha256', 'rzp_wh_secret_123456')
      .update(rzpFailBody)
      .digest('hex');
    const failRes = await processRazorpayWebhook(rzpFailBody, rzpFailSig);
    expect(failRes.ok).toBe(true);
    expect((await Subscription.findOne({ userId }).lean())?.status).toBe('past_due');

    // Razorpay client verify rejects invalid signature, and binds strictly to server CheckoutOrder
    await CheckoutOrder.create({
      orderId: 'order_rzp_2',
      userId,
      planId: 'business',
      billingInterval: 'monthly',
      currency: 'INR',
      amountMinor: 99900,
      provider: 'razorpay',
      status: 'pending',
      expiresAt: new Date(Date.now() + 30 * 60_000),
    });

    mockCookie(cookie);
    const badVerify = await razorpayVerifyPost(
      makeReq('http://localhost:3000/api/billing/razorpay/verify', 'POST', {
        orderId: 'order_rzp_2',
        paymentId: 'pay_rzp_2',
        signature: '00000000000000000000',
      })
    );
    expect(badVerify.status).toBe(400);

    const validRzpSig = createHmac('sha256', 'rzp_test_secret_123456')
      .update('order_rzp_2|pay_rzp_2')
      .digest('hex');
    const goodVerify = await razorpayVerifyPost(
      makeReq('http://localhost:3000/api/billing/razorpay/verify', 'POST', {
        orderId: 'order_rzp_2',
        paymentId: 'pay_rzp_2',
        signature: validRzpSig,
      })
    );
    expect(goodVerify.status).toBe(200);
    expect((await User.findById(userId).lean())?.planId).toBe('business');

    // Reusing the same orderId is rejected
    const reuseVerify = await razorpayVerifyPost(
      makeReq('http://localhost:3000/api/billing/razorpay/verify', 'POST', {
        orderId: 'order_rzp_2',
        paymentId: 'pay_rzp_2_retry',
        signature: createHmac('sha256', 'rzp_test_secret_123456')
          .update('order_rzp_2|pay_rzp_2_retry')
          .digest('hex'),
      })
    );
    expect(reuseVerify.status).toBe(400);

    // Ownership isolation: Bob's billing status has 0 transactions
    mockCookie(cookieB);
    const bobStatus = await (
      await billingStatusGet(makeReq('http://localhost:3000/api/billing/status'))
    ).json();
    expect(bobStatus.transactions).toHaveLength(0);
    expect(bobStatus.plan.planId).toBe('free');

    // Bob cannot access admin billing
    const bobAdmin = await adminBillingGet(
      makeReq('http://localhost:3000/api/admin/billing')
    );
    expect(bobAdmin.status).toBe(403);

    // Alice cancels immediately -> downgraded to free
    mockCookie(cookie);
    const cancelRes = await cancelPost(
      makeReq('http://localhost:3000/api/billing/cancel', 'POST', { immediate: true })
    );
    expect(cancelRes.status).toBe(200);
    expect((await cancelRes.json()).effectivePlan).toBe('free');
    expect((await User.findById(userId).lean())?.planId).toBe('free');

    // Admin billing overview succeeds
    const adminRes = await adminLoginPost(
      makeReq('http://localhost:3000/api/auth/login', 'POST', {
        username: 'admin',
        password: 'super-secret-admin-password',
      })
    );
    mockCookie(adminRes.cookies.get(SESSION_COOKIE_NAME)?.value);
    const adminBillRes = await adminBillingGet(
      makeReq('http://localhost:3000/api/admin/billing')
    );
    expect(adminBillRes.status).toBe(200);
    const adminBill = await adminBillRes.json();
    expect(adminBill.failedPayments).toBe(1);
    expect(adminBill.revenueByCurrency.length).toBeGreaterThanOrEqual(1);
  });

  it('prevents Razorpay Starter->Business plan substitution, recovers from transient webhook failure, and enforces expiry, renewals, refunds, and out-of-order protection', async () => {
    const { cookie, userId } = await registerAndVerifyUser('SecUser', 'sec-bill@example.com');
    const { cookie: otherCookie } = await registerAndVerifyUser('OtherUser', 'other-sec@example.com');

    // 1. Plan substitution attack: user creates Starter order (19900), tries to pass planId: 'business'
    await CheckoutOrder.create({
      orderId: 'order_starter_only',
      userId,
      planId: 'starter',
      billingInterval: 'monthly',
      currency: 'INR',
      amountMinor: 19900,
      provider: 'razorpay',
      status: 'pending',
      expiresAt: new Date(Date.now() + 30 * 60_000),
    });

    // Other user cannot claim this order
    mockCookie(otherCookie);
    const stolenOrderRes = await razorpayVerifyPost(
      makeReq('http://localhost:3000/api/billing/razorpay/verify', 'POST', {
        orderId: 'order_starter_only',
        paymentId: 'pay_starter_1',
        signature: createHmac('sha256', 'rzp_test_secret_123456')
          .update('order_starter_only|pay_starter_1')
          .digest('hex'),
      })
    );
    expect(stolenOrderRes.status).toBe(400);

    // Owner tries to substitute business plan in body -> server ignores it and activates Starter only
    mockCookie(cookie);
    const subAttackRes = await razorpayVerifyPost(
      makeReq('http://localhost:3000/api/billing/razorpay/verify', 'POST', {
        orderId: 'order_starter_only',
        paymentId: 'pay_starter_1',
        signature: createHmac('sha256', 'rzp_test_secret_123456')
          .update('order_starter_only|pay_starter_1')
          .digest('hex'),
        planId: 'business',
        billingInterval: 'yearly',
      })
    );
    expect(subAttackRes.status).toBe(200);
    expect((await User.findById(userId).lean())?.planId).toBe('starter');

    // 2. Transient webhook failure -> marks failed (500), retry succeeds (200)
    const retryBody = JSON.stringify({
      id: 'evt_retry_1',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_retry',
          subscription: 'sub_stripe_retry',
          payment_intent: 'pi_stripe_retry',
          amount_total: 599,
          metadata: { userId, planId: 'pro', interval: 'monthly' },
        },
      },
    });
    const ts = Math.floor(Date.now() / 1000);
    const retrySig = `t=${ts},v1=${createHmac('sha256', 'whsec_test_123456')
      .update(`${ts}.${retryBody}`)
      .digest('hex')}`;

    const findSpy = vi
      .spyOn(User, 'findById')
      .mockRejectedValueOnce(new Error('Transient DB timeout'));
    const failWh = await processStripeWebhook(retryBody, retrySig);
    expect(failWh.status).toBe(500);
    expect((await WebhookEvent.findOne({ eventId: 'evt_retry_1' }).lean())?.status).toBe(
      'failed'
    );
    findSpy.mockRestore();

    const okWh = await processStripeWebhook(retryBody, retrySig);
    expect(okWh).toEqual({ ok: true, status: 200, duplicate: false });
    expect((await User.findById(userId).lean())?.planId).toBe('pro');

    // 3. Out-of-order delayed failure for an older order does NOT mark newer active sub past_due
    const delayedFailBody = JSON.stringify({
      event: 'payment.failed',
      created_at: Math.floor((Date.now() - 3600_000) / 1000),
      payload: {
        payment: {
          entity: {
            id: 'pay_old_fail',
            order_id: 'order_old_1',
            amount: 19900,
            error_description: 'Delayed failure',
            notes: { userId, planId: 'starter', interval: 'monthly' },
          },
        },
      },
    });
    const delayedRes = await processRazorpayWebhook(
      delayedFailBody,
      createHmac('sha256', 'rzp_wh_secret_123456')
        .update(delayedFailBody)
        .digest('hex')
    );
    expect(delayedRes.ok).toBe(true);
    expect(
      (await Subscription.findOne({ providerSubscriptionId: 'sub_stripe_retry' }).lean())?.status
    ).toBe('active');

    // 4. Stripe invoice.paid renewal extends period and records renewal invoice
    const renewalBody = JSON.stringify({
      id: 'evt_renew_1',
      type: 'invoice.paid',
      data: {
        object: {
          id: 'in_1',
          subscription: 'sub_stripe_retry',
          payment_intent: 'pi_renew_1',
          amount_paid: 599,
          billing_reason: 'subscription_cycle',
        },
      },
    });
    const renewSig = `t=${ts},v1=${createHmac('sha256', 'whsec_test_123456')
      .update(`${ts}.${renewalBody}`)
      .digest('hex')}`;
    const renewRes = await processStripeWebhook(renewalBody, renewSig);
    expect(renewRes.ok).toBe(true);
    expect(await PaymentTransaction.countDocuments({ providerPaymentId: 'pi_renew_1' })).toBe(1);

    // 5. Partial refund does NOT revoke subscription; full refund DOES revoke
    const partialRefundBody = JSON.stringify({
      id: 'evt_ref_partial',
      type: 'charge.refunded',
      data: {
        object: {
          id: 'ch_1',
          payment_intent: 'pi_renew_1',
          amount_refunded: 200,
          amount: 599,
        },
      },
    });
    await processStripeWebhook(
      partialRefundBody,
      `t=${ts},v1=${createHmac('sha256', 'whsec_test_123456')
        .update(`${ts}.${partialRefundBody}`)
        .digest('hex')}`
    );
    expect((await User.findById(userId).lean())?.planId).toBe('pro');

    const fullRefundBody = JSON.stringify({
      id: 'evt_ref_full',
      type: 'charge.refunded',
      data: {
        object: {
          id: 'ch_1',
          payment_intent: 'pi_renew_1',
          amount_refunded: 599,
          amount: 599,
        },
      },
    });
    await processStripeWebhook(
      fullRefundBody,
      `t=${ts},v1=${createHmac('sha256', 'whsec_test_123456')
        .update(`${ts}.${fullRefundBody}`)
        .digest('hex')}`
    );
    expect((await User.findById(userId).lean())?.planId).toBe('free');

    // 6. Expiry enforcement: unexpired cancelAtPeriodEnd retains plan, expired downgrades to free
    await activateVerifiedSubscription({
      userId,
      planId: 'starter',
      billingInterval: 'monthly',
      provider: 'razorpay',
      providerSubscriptionId: 'sub_rzp_exp',
      providerPaymentId: 'pay_rzp_exp',
      currency: 'INR',
      amountMinor: 19900,
    });
    await Subscription.updateOne(
      { providerSubscriptionId: 'sub_rzp_exp' },
      { $set: { cancelAtPeriodEnd: true } }
    );
    expect(await syncUserSubscriptionExpiry(userId)).toBe('starter');

    await Subscription.updateOne(
      { providerSubscriptionId: 'sub_rzp_exp' },
      { $set: { currentPeriodEnd: new Date(Date.now() - 60_000) } }
    );
    expect(await syncUserSubscriptionExpiry(userId)).toBe('free');
    expect((await User.findById(userId).lean())?.planId).toBe('free');

    // 7. Invoice number uniqueness
    const invoices = new Set<string>();
    for (let i = 0; i < 200; i++) {
      invoices.add(generateInvoiceNumber());
    }
    expect(invoices.size).toBe(200);
  });

  it('enforces all 6 monthly and 6 annual INR/USD prices across entitlements, Stripe, and Razorpay checkout', async () => {
    expect(getServerPlanAmountMinor('starter', 'monthly', 'INR')).toBe(19900);
    expect(getServerPlanAmountMinor('starter', 'yearly', 'INR')).toBe(199000);
    expect(getServerPlanAmountMinor('pro', 'monthly', 'INR')).toBe(49900);
    expect(getServerPlanAmountMinor('pro', 'yearly', 'INR')).toBe(499000);
    expect(getServerPlanAmountMinor('business', 'monthly', 'INR')).toBe(99900);
    expect(getServerPlanAmountMinor('business', 'yearly', 'INR')).toBe(999000);

    expect(getServerPlanAmountMinor('starter', 'monthly', 'USD')).toBe(299);
    expect(getServerPlanAmountMinor('starter', 'yearly', 'USD')).toBe(2990);
    expect(getServerPlanAmountMinor('pro', 'monthly', 'USD')).toBe(599);
    expect(getServerPlanAmountMinor('pro', 'yearly', 'USD')).toBe(5990);
    expect(getServerPlanAmountMinor('business', 'monthly', 'USD')).toBe(1199);
    expect(getServerPlanAmountMinor('business', 'yearly', 'USD')).toBe(11990);

    const { cookie, userId } = await registerAndVerifyUser('AnnualBuyer', 'annual-buyer@example.com');
    mockCookie(cookie);

    process.env.STRIPE_SECRET_KEY = 'sk_test_mock_123456';
    process.env.RAZORPAY_KEY_ID = 'rzp_test_key_123456';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: 'cs_annual_pro', url: 'https://checkout.stripe.com/pay/cs_annual_pro' }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: 'order_rzp_annual_starter', amount: 199000, currency: 'INR' }),
          { status: 200 }
        )
      );

    // Stripe annual Pro USD checkout -> 5990 cents, recurring interval year
    const stripeRes = await checkoutPost(
      makeReq('http://localhost:3000/api/billing/checkout', 'POST', {
        planId: 'pro',
        billingInterval: 'yearly',
        provider: 'stripe',
      })
    );
    expect(stripeRes.status).toBe(200);
    const stripeOrder = await CheckoutOrder.findOne({ orderId: 'cs_annual_pro' }).lean();
    expect(stripeOrder?.amountMinor).toBe(5990);
    expect(stripeOrder?.currency).toBe('USD');
    expect(stripeOrder?.billingInterval).toBe('yearly');
    const stripeBodySent = String(fetchSpy.mock.calls[0]?.[1]?.body ?? '');
    expect(stripeBodySent).toContain('line_items%5B0%5D%5Bprice_data%5D%5Bunit_amount%5D=5990');
    expect(stripeBodySent).toContain('line_items%5B0%5D%5Bprice_data%5D%5Brecurring%5D%5Binterval%5D=year');

    // Razorpay annual Starter INR checkout + verify -> 199000 paise and ~365 day period
    const rzpRes = await checkoutPost(
      makeReq('http://localhost:3000/api/billing/checkout', 'POST', {
        planId: 'starter',
        billingInterval: 'yearly',
        provider: 'razorpay',
      })
    );
    expect(rzpRes.status).toBe(200);

    const rzpSig = createHmac('sha256', 'rzp_test_secret_123456')
      .update('order_rzp_annual_starter|pay_rzp_annual_1')
      .digest('hex');
    const verifyRes = await razorpayVerifyPost(
      makeReq('http://localhost:3000/api/billing/razorpay/verify', 'POST', {
        orderId: 'order_rzp_annual_starter',
        paymentId: 'pay_rzp_annual_1',
        signature: rzpSig,
      })
    );
    expect(verifyRes.status).toBe(200);

    const activeSub = await Subscription.findOne({
      userId,
      providerSubscriptionId: 'order_rzp_annual_starter',
    }).lean();
    expect(activeSub?.amountMinor).toBe(199000);
    expect(activeSub?.billingInterval).toBe('yearly');
    const days =
      ((activeSub?.currentPeriodEnd.getTime() ?? 0) -
        (activeSub?.currentPeriodStart.getTime() ?? 0)) /
      86_400_000;
    expect(Math.round(days)).toBe(365);

    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.RAZORPAY_KEY_ID;
  });
});
