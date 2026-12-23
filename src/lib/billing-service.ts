import { randomBytes } from 'crypto';
import mongoose from 'mongoose';
import { recordAuditLog } from '@/lib/audit';
import {
  isRazorpayConfigured,
  isStripeConfigured,
  verifyRazorpayWebhookSignature,
  verifyStripeWebhookSignature,
} from '@/lib/billing-providers';
import {
  checkMonthlyScanQuota,
  checkQrCreationQuota,
  getPlanQuota,
  getServerPlanAmountMinor,
} from '@/lib/entitlements';
import { getPlatformSettingsSafe } from '@/lib/platform-settings';
import { PaymentTransaction } from '@/models/PaymentTransaction';
import {
  Subscription,
  type BillingCurrency,
  type BillingInterval,
  type BillingProvider,
} from '@/models/Subscription';
import { User, type PlanId } from '@/models/User';
import { WebhookEvent } from '@/models/WebhookEvent';

export function generateInvoiceNumber(): string {
  const ym = new Date().toISOString().slice(0, 7).replace('-', '');
  const hex = randomBytes(4).toString('hex').toUpperCase();
  return `QRZ-${ym}-${hex}`;
}

async function createPaymentTransactionSafe(params: {
  userId: mongoose.Types.ObjectId | string;
  ownerId: string;
  subscriptionId: mongoose.Types.ObjectId | null;
  provider: BillingProvider;
  providerPaymentId: string;
  providerOrderId?: string;
  planId: PlanId;
  billingInterval: BillingInterval;
  currency: BillingCurrency;
  amountMinor: number;
  status: 'succeeded' | 'failed' | 'pending' | 'refunded';
  failureReason?: string;
  includeInvoice?: boolean;
}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await PaymentTransaction.create({
        userId: params.userId,
        ownerId: params.ownerId,
        subscriptionId: params.subscriptionId,
        provider: params.provider,
        providerPaymentId: params.providerPaymentId,
        providerOrderId: params.providerOrderId ?? '',
        planId: params.planId,
        billingInterval: params.billingInterval,
        currency: params.currency,
        amountMinor: params.amountMinor,
        status: params.status,
        invoiceNumber: params.includeInvoice ? generateInvoiceNumber() : undefined,
        failureReason: (params.failureReason ?? '').slice(0, 300),
      });
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? (err as { code?: number }).code
          : undefined;
      const keyPattern =
        typeof err === 'object' && err !== null && 'keyPattern' in err
          ? (err as { keyPattern?: Record<string, unknown> }).keyPattern
          : undefined;
      if (code === 11000 && keyPattern && 'invoiceNumber' in keyPattern && attempt < 2) {
        continue;
      }
      throw err;
    }
  }
  throw new Error('Failed to generate unique invoice number.');
}

export async function activateVerifiedSubscription(params: {
  userId: string;
  planId: PlanId;
  billingInterval: BillingInterval;
  provider: BillingProvider;
  providerSubscriptionId: string;
  providerCustomerId?: string;
  providerPaymentId: string;
  providerOrderId?: string;
  currency: BillingCurrency;
  amountMinor: number;
}) {
  if (params.planId === 'free') {
    throw new Error('Cannot activate a paid subscription for the free plan.');
  }

  const expectedAmount = getServerPlanAmountMinor(
    params.planId,
    params.billingInterval,
    params.currency
  );
  if (params.amountMinor !== expectedAmount) {
    throw new Error(
      `Payment amount mismatch: expected ${expectedAmount} ${params.currency}, got ${params.amountMinor}.`
    );
  }

  const existingTx = await PaymentTransaction.findOne({
    providerPaymentId: params.providerPaymentId,
  })
    .lean()
    .exec();
  if (existingTx) {
    return { duplicate: true, transactionId: String(existingTx._id) };
  }

  const user = await User.findById(params.userId).exec();
  if (!user) {
    throw new Error('User account not found.');
  }

  const now = new Date();
  const periodDays = params.billingInterval === 'yearly' ? 365 : 30;
  const periodEnd = new Date(now.getTime() + periodDays * 86_400_000);
  const ownerId = String(user._id);

  await Subscription.updateMany(
    {
      userId: user._id,
      providerSubscriptionId: { $ne: params.providerSubscriptionId },
      status: { $in: ['active', 'trialing', 'past_due'] },
    },
    { $set: { status: 'canceled', canceledAt: now, cancelAtPeriodEnd: false } }
  ).exec();

  const subscription = await Subscription.findOneAndUpdate(
    { providerSubscriptionId: params.providerSubscriptionId },
    {
      $set: {
        userId: user._id,
        ownerId,
        planId: params.planId,
        billingInterval: params.billingInterval,
        provider: params.provider,
        providerCustomerId: params.providerCustomerId ?? '',
        status: 'active',
        currency: params.currency,
        amountMinor: params.amountMinor,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
        canceledAt: null,
      },
    },
    { upsert: true, returnDocument: 'after' }
  ).exec();

  const tx = await createPaymentTransactionSafe({
    userId: user._id,
    ownerId,
    subscriptionId: subscription._id,
    provider: params.provider,
    providerPaymentId: params.providerPaymentId,
    providerOrderId: params.providerOrderId ?? '',
    planId: params.planId,
    billingInterval: params.billingInterval,
    currency: params.currency,
    amountMinor: params.amountMinor,
    status: 'succeeded',
    includeInvoice: true,
  });

  user.planId = params.planId;
  await user.save();

  await recordAuditLog({
    actorId: ownerId,
    actorRole: user.role,
    action: 'billing.subscription_activated',
    targetType: 'user',
    targetId: ownerId,
    metadata: {
      planId: params.planId,
      provider: params.provider,
      currency: params.currency,
      amountMinor: params.amountMinor,
    },
  });

  return {
    duplicate: false,
    subscriptionId: String(subscription._id),
    transactionId: String(tx._id),
  };
}

export async function recordFailedPayment(params: {
  userId: string;
  planId: PlanId;
  billingInterval: BillingInterval;
  provider: BillingProvider;
  providerSubscriptionId?: string;
  providerPaymentId: string;
  providerOrderId?: string;
  currency: BillingCurrency;
  amountMinor: number;
  failureReason: string;
  eventCreatedAt?: Date;
}) {
  if (!mongoose.isValidObjectId(params.userId)) return null;
  const existing = await PaymentTransaction.findOne({
    providerPaymentId: params.providerPaymentId,
  })
    .lean()
    .exec();
  if (existing) return existing;

  const ownerId = params.userId;

  // Match only the exact subscription referenced by this failure event
  const subQuery: Record<string, unknown> = {
    userId: params.userId,
    status: 'active',
  };
  if (params.providerSubscriptionId) {
    subQuery.providerSubscriptionId = params.providerSubscriptionId;
  } else if (params.providerOrderId) {
    subQuery.providerSubscriptionId = params.providerOrderId;
  }

  const matchedSub =
    params.providerSubscriptionId || params.providerOrderId
      ? await Subscription.findOne(subQuery).exec()
      : null;

  if (matchedSub) {
    const isStaleEvent =
      params.eventCreatedAt &&
      matchedSub.currentPeriodStart.getTime() > params.eventCreatedAt.getTime();
    if (!isStaleEvent) {
      matchedSub.status = 'past_due';
      await matchedSub.save();
    }
  }

  return createPaymentTransactionSafe({
    userId: params.userId,
    ownerId,
    subscriptionId: matchedSub?._id ?? null,
    provider: params.provider,
    providerPaymentId: params.providerPaymentId,
    providerOrderId: params.providerOrderId ?? '',
    planId: params.planId,
    billingInterval: params.billingInterval,
    currency: params.currency,
    amountMinor: params.amountMinor,
    status: 'failed',
    failureReason: params.failureReason,
    includeInvoice: false,
  });
}

/**
 * Idempotently checks and enforces subscription expiration.
 * Never downgrades a subscription before currentPeriodEnd has passed.
 */
export async function syncUserSubscriptionExpiry(userId: string): Promise<PlanId> {
  if (!mongoose.isValidObjectId(userId)) return 'free';

  const user = await User.findById(userId).select('planId').exec();
  if (!user) return 'free';

  const now = new Date();
  const sub = await Subscription.findOne({
    userId,
    status: { $in: ['active', 'trialing', 'past_due'] },
  })
    .sort({ currentPeriodEnd: -1 })
    .exec();

  if (!sub) {
    return user.planId;
  }

  const isExpired = sub.currentPeriodEnd.getTime() <= now.getTime();
  if (!isExpired) {
    return user.planId;
  }

  const shouldDowngrade =
    sub.cancelAtPeriodEnd || sub.status === 'past_due' || sub.provider === 'razorpay';

  if (!shouldDowngrade) {
    return user.planId;
  }

  sub.status = 'canceled';
  sub.cancelAtPeriodEnd = false;
  if (!sub.canceledAt) sub.canceledAt = now;
  await sub.save();

  // Only downgrade if no other unexpired active subscription exists
  const newerActive = await Subscription.findOne({
    userId,
    status: { $in: ['active', 'trialing'] },
    currentPeriodEnd: { $gt: now },
  })
    .lean()
    .exec();

  if (!newerActive) {
    user.planId = 'free';
    await user.save();
    await recordAuditLog({
      actorId: userId,
      actorRole: 'system',
      action: 'billing.subscription_expired',
      targetType: 'user',
      targetId: userId,
      metadata: { expiredSubscriptionId: String(sub._id) },
    });
    return 'free';
  }

  return newerActive.planId;
}

export async function cancelUserSubscription(
  userId: string,
  immediate = false
): Promise<{ canceled: boolean; effectivePlan: PlanId }> {
  if (userId === 'admin') {
    return { canceled: false, effectivePlan: 'business' };
  }

  const sub = await Subscription.findOne({
    userId,
    status: { $in: ['active', 'trialing', 'past_due'] },
  }).exec();

  if (!sub) {
    await User.updateOne({ _id: userId }, { $set: { planId: 'free' } }).exec();
    return { canceled: true, effectivePlan: 'free' };
  }

  if (immediate) {
    sub.status = 'canceled';
    sub.canceledAt = new Date();
    sub.cancelAtPeriodEnd = false;
    await sub.save();
    await User.updateOne({ _id: userId }, { $set: { planId: 'free' } }).exec();
    await recordAuditLog({
      actorId: userId,
      actorRole: 'user',
      action: 'billing.subscription_canceled_immediate',
      targetType: 'user',
      targetId: userId,
    });
    return { canceled: true, effectivePlan: 'free' };
  }

  sub.cancelAtPeriodEnd = true;
  sub.canceledAt = new Date();
  await sub.save();
  await recordAuditLog({
    actorId: userId,
    actorRole: 'user',
    action: 'billing.subscription_cancel_scheduled',
    targetType: 'user',
    targetId: userId,
  });
  return { canceled: true, effectivePlan: sub.planId };
}

export async function getBillingStatus(
  userId: string,
  ownerId: string,
  planId: PlanId
) {
  const effectivePlan =
    userId === 'admin' ? planId : await syncUserSubscriptionExpiry(userId);
  const settings = await getPlatformSettingsSafe();

  const [qrQuota, scanQuota, subscription, transactions] = await Promise.all([
    checkQrCreationQuota(ownerId, effectivePlan),
    checkMonthlyScanQuota(ownerId, effectivePlan, settings.freePlanMaxMonthlyScans),
    userId === 'admin'
      ? Promise.resolve(null)
      : Subscription.findOne({ ownerId })
          .sort({ updatedAt: -1 })
          .lean()
          .exec(),
    userId === 'admin'
      ? Promise.resolve([])
      : PaymentTransaction.find({ ownerId })
          .sort({ createdAt: -1 })
          .limit(20)
          .lean()
          .exec(),
  ]);

  return {
    plan: getPlanQuota(effectivePlan),
    usage: {
      qrCodes: qrQuota,
      monthlyScans: scanQuota,
    },
    subscription: subscription
      ? {
          id: String(subscription._id),
          planId: subscription.planId,
          billingInterval: subscription.billingInterval,
          provider: subscription.provider,
          status: subscription.status,
          currency: subscription.currency,
          amountMinor: subscription.amountMinor,
          currentPeriodEnd: subscription.currentPeriodEnd.toISOString(),
          cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        }
      : null,
    transactions: transactions.map((t) => ({
      id: String(t._id),
      provider: t.provider,
      planId: t.planId,
      billingInterval: t.billingInterval,
      currency: t.currency,
      amountMinor: t.amountMinor,
      status: t.status,
      invoiceNumber: t.invoiceNumber ?? '',
      failureReason: t.failureReason,
      createdAt: t.createdAt.toISOString(),
    })),
    providers: {
      stripeConfigured: isStripeConfigured(),
      razorpayConfigured: isRazorpayConfigured(),
    },
  };
}

async function claimWebhookEvent(
  provider: 'stripe' | 'razorpay',
  eventId: string,
  eventType: string
): Promise<'claimed' | 'duplicate' | 'concurrent'> {
  try {
    await WebhookEvent.create({
      provider,
      eventId,
      eventType,
      status: 'processing',
      attempts: 1,
      processedAt: null,
    });
    return 'claimed';
  } catch (err: unknown) {
    const isDuplicate =
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: number }).code === 11000;
    if (!isDuplicate) throw err;

    const existing = await WebhookEvent.findOne({ provider, eventId }).lean().exec();
    if (!existing) return 'concurrent';
    if (existing.status === 'processed') return 'duplicate';
    if (existing.status === 'processing') return 'concurrent';

    // Atomically re-claim a previously failed event for retry
    const reclaimed = await WebhookEvent.findOneAndUpdate(
      { provider, eventId, status: 'failed' },
      { $set: { status: 'processing', error: '' }, $inc: { attempts: 1 } },
      { returnDocument: 'after' }
    ).exec();
    return reclaimed ? 'claimed' : 'concurrent';
  }
}

async function markWebhookProcessed(
  provider: 'stripe' | 'razorpay',
  eventId: string
): Promise<void> {
  await WebhookEvent.updateOne(
    { provider, eventId },
    { $set: { status: 'processed', processedAt: new Date(), error: '' } }
  ).exec();
}

async function markWebhookFailed(
  provider: 'stripe' | 'razorpay',
  eventId: string,
  err: unknown
): Promise<void> {
  const msg = err instanceof Error ? err.message : 'Webhook processing failed';
  await WebhookEvent.updateOne(
    { provider, eventId },
    { $set: { status: 'failed', error: msg.slice(0, 300) } }
  ).exec();
}

async function handleStripeRenewal(
  subscriptionId: string,
  paymentIntentId: string,
  amountPaid: number
) {
  if (!subscriptionId || amountPaid <= 0) return;

  const existingTx = await PaymentTransaction.findOne({
    providerPaymentId: paymentIntentId,
  })
    .lean()
    .exec();
  if (existingTx) return;

  const sub = await Subscription.findOne({
    provider: 'stripe',
    providerSubscriptionId: subscriptionId,
  }).exec();
  if (!sub) return;

  const expected = getServerPlanAmountMinor(sub.planId, sub.billingInterval, sub.currency);
  if (amountPaid !== expected && amountPaid !== sub.amountMinor) {
    throw new Error(
      `Renewal amount mismatch: expected ${expected} ${sub.currency}, got ${amountPaid}.`
    );
  }

  const now = new Date();
  const baseStart =
    sub.currentPeriodEnd.getTime() > now.getTime() ? sub.currentPeriodEnd : now;
  const periodDays = sub.billingInterval === 'yearly' ? 365 : 30;
  sub.currentPeriodStart = now;
  sub.currentPeriodEnd = new Date(baseStart.getTime() + periodDays * 86_400_000);
  sub.status = 'active';
  sub.cancelAtPeriodEnd = false;
  await sub.save();

  await User.updateOne({ _id: sub.userId }, { $set: { planId: sub.planId } }).exec();

  await createPaymentTransactionSafe({
    userId: sub.userId,
    ownerId: sub.ownerId,
    subscriptionId: sub._id,
    provider: 'stripe',
    providerPaymentId: paymentIntentId,
    planId: sub.planId,
    billingInterval: sub.billingInterval,
    currency: sub.currency,
    amountMinor: amountPaid,
    status: 'succeeded',
    includeInvoice: true,
  });
}

async function handleFullOrPartialRefund(params: {
  provider: 'stripe' | 'razorpay';
  providerPaymentId: string;
  refundedAmountMinor: number;
  totalAmountMinor?: number;
}) {
  if (!params.providerPaymentId) return;
  const tx = await PaymentTransaction.findOne({
    providerPaymentId: params.providerPaymentId,
  }).exec();
  if (!tx) return;

  const total = params.totalAmountMinor && params.totalAmountMinor > 0
    ? params.totalAmountMinor
    : tx.amountMinor;
  const isFullRefund = params.refundedAmountMinor >= total;

  if (!isFullRefund) {
    await recordAuditLog({
      actorId: tx.ownerId,
      actorRole: 'system',
      action: 'billing.partial_refund_recorded',
      targetType: 'user',
      targetId: tx.ownerId,
      metadata: {
        provider: params.provider,
        providerPaymentId: params.providerPaymentId,
        refundedAmountMinor: params.refundedAmountMinor,
      },
    });
    return;
  }

  tx.status = 'refunded';
  await tx.save();

  if (tx.subscriptionId) {
    await Subscription.updateOne(
      { _id: tx.subscriptionId },
      { $set: { status: 'canceled', canceledAt: new Date(), cancelAtPeriodEnd: false } }
    ).exec();
  }

  const otherActive = await Subscription.findOne({
    userId: tx.userId,
    status: 'active',
    currentPeriodEnd: { $gt: new Date() },
  })
    .lean()
    .exec();

  if (!otherActive) {
    await User.updateOne({ _id: tx.userId }, { $set: { planId: 'free' } }).exec();
  }

  await recordAuditLog({
    actorId: tx.ownerId,
    actorRole: 'system',
    action: 'billing.full_refund_processed',
    targetType: 'user',
    targetId: tx.ownerId,
    metadata: {
      provider: params.provider,
      providerPaymentId: params.providerPaymentId,
    },
  });
}

export async function processStripeWebhook(
  rawBody: string,
  signatureHeader: string | null,
  secretOverride?: string
): Promise<{ ok: boolean; status: number; duplicate?: boolean; reason?: string }> {
  if (!verifyStripeWebhookSignature(rawBody, signatureHeader, secretOverride)) {
    return { ok: false, status: 401, reason: 'Invalid Stripe webhook signature.' };
  }

  let event: {
    id?: string;
    type?: string;
    created?: number;
    data?: { object?: Record<string, unknown> };
  };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return { ok: false, status: 400, reason: 'Invalid JSON payload.' };
  }

  if (!event.id || !event.type) {
    return { ok: false, status: 400, reason: 'Missing Stripe event id or type.' };
  }

  const claim = await claimWebhookEvent('stripe', event.id, event.type);
  if (claim === 'duplicate') {
    return { ok: true, status: 200, duplicate: true };
  }
  if (claim === 'concurrent') {
    return { ok: false, status: 409, reason: 'Event currently processing.' };
  }

  const obj = event.data?.object ?? {};
  const meta = (obj.metadata ?? {}) as Record<string, string>;
  const eventCreatedAt =
    typeof event.created === 'number' ? new Date(event.created * 1000) : undefined;

  try {
    if (event.type === 'checkout.session.completed' && meta.userId && meta.planId) {
      await activateVerifiedSubscription({
        userId: meta.userId,
        planId: meta.planId as PlanId,
        billingInterval: (meta.interval as BillingInterval) || 'monthly',
        provider: 'stripe',
        providerSubscriptionId: String(obj.subscription || obj.id || event.id),
        providerCustomerId: String(obj.customer || ''),
        providerPaymentId: String(obj.payment_intent || obj.id || event.id),
        currency: 'USD',
        amountMinor: Number(obj.amount_total ?? 0),
      });
    } else if (
      (event.type === 'invoice.paid' || event.type === 'invoice.payment_succeeded') &&
      obj.subscription &&
      obj.billing_reason !== 'subscription_create'
    ) {
      await handleStripeRenewal(
        String(obj.subscription),
        String(obj.payment_intent || obj.id || event.id),
        Number(obj.amount_paid ?? 0)
      );
    } else if (event.type === 'invoice.payment_failed' && meta.userId) {
      await recordFailedPayment({
        userId: meta.userId,
        planId: (meta.planId as PlanId) || 'pro',
        billingInterval: (meta.interval as BillingInterval) || 'monthly',
        provider: 'stripe',
        providerSubscriptionId: obj.subscription ? String(obj.subscription) : undefined,
        providerPaymentId: String(obj.payment_intent || obj.id || event.id),
        currency: 'USD',
        amountMinor: Number(obj.amount_due ?? 0),
        failureReason: 'Stripe invoice payment failed.',
        eventCreatedAt,
      });
    } else if (event.type === 'charge.refunded') {
      await handleFullOrPartialRefund({
        provider: 'stripe',
        providerPaymentId: String(obj.payment_intent || obj.id || ''),
        refundedAmountMinor: Number(obj.amount_refunded ?? 0),
        totalAmountMinor: Number(obj.amount ?? 0),
      });
    } else if (event.type === 'customer.subscription.deleted' && obj.id) {
      const sub = await Subscription.findOne({
        providerSubscriptionId: String(obj.id),
      }).exec();
      if (sub) {
        await cancelUserSubscription(String(sub.userId), true);
      }
    }

    await markWebhookProcessed('stripe', event.id);
    return { ok: true, status: 200, duplicate: false };
  } catch (err) {
    await markWebhookFailed('stripe', event.id, err);
    return { ok: false, status: 500, reason: 'Webhook processing failed; retryable.' };
  }
}

export async function processRazorpayWebhook(
  rawBody: string,
  signatureHeader: string | null,
  secretOverride?: string,
  razorpayEventIdHeader?: string | null
): Promise<{ ok: boolean; status: number; duplicate?: boolean; reason?: string }> {
  if (!verifyRazorpayWebhookSignature(rawBody, signatureHeader, secretOverride)) {
    return { ok: false, status: 401, reason: 'Invalid Razorpay webhook signature.' };
  }

  let payload: {
    event?: string;
    created_at?: number;
    payload?: {
      payment?: { entity?: Record<string, unknown> };
      subscription?: { entity?: Record<string, unknown> };
      refund?: { entity?: Record<string, unknown> };
    };
  };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return { ok: false, status: 400, reason: 'Invalid JSON payload.' };
  }

  const eventType = payload.event ?? 'unknown';
  const payment = payload.payload?.payment?.entity ?? {};
  const subEntity = payload.payload?.subscription?.entity ?? {};
  const refundEntity = payload.payload?.refund?.entity ?? {};

  const entityId = String(
    payment.id || subEntity.id || refundEntity.id || ''
  );
  const eventId = razorpayEventIdHeader?.trim() || (entityId ? `${eventType}:${entityId}` : '');

  if (!eventId) {
    return { ok: false, status: 400, reason: 'Missing Razorpay entity/event id.' };
  }

  const claim = await claimWebhookEvent('razorpay', eventId, eventType);
  if (claim === 'duplicate') {
    return { ok: true, status: 200, duplicate: true };
  }
  if (claim === 'concurrent') {
    return { ok: false, status: 409, reason: 'Event currently processing.' };
  }

  const eventCreatedAt =
    typeof payload.created_at === 'number'
      ? new Date(payload.created_at * 1000)
      : undefined;

  try {
    const notes = (payment.notes ?? subEntity.notes ?? {}) as Record<string, string>;

    if (
      (eventType === 'payment.captured' || eventType === 'subscription.charged') &&
      notes.userId &&
      notes.planId
    ) {
      await activateVerifiedSubscription({
        userId: notes.userId,
        planId: notes.planId as PlanId,
        billingInterval: (notes.interval as BillingInterval) || 'monthly',
        provider: 'razorpay',
        providerSubscriptionId: String(
          payment.subscription_id || subEntity.id || payment.order_id || payment.id
        ),
        providerPaymentId: String(payment.id),
        providerOrderId: String(payment.order_id || ''),
        currency: 'INR',
        amountMinor: Number(payment.amount ?? 0),
      });
    } else if (eventType === 'payment.failed' && notes.userId) {
      await recordFailedPayment({
        userId: notes.userId,
        planId: (notes.planId as PlanId) || 'pro',
        billingInterval: (notes.interval as BillingInterval) || 'monthly',
        provider: 'razorpay',
        providerSubscriptionId: payment.subscription_id
          ? String(payment.subscription_id)
          : undefined,
        providerPaymentId: String(payment.id),
        providerOrderId: String(payment.order_id || ''),
        currency: 'INR',
        amountMinor: Number(payment.amount ?? 0),
        failureReason: String(payment.error_description || 'Razorpay payment failed.'),
        eventCreatedAt,
      });
    } else if (eventType === 'refund.processed' && refundEntity.payment_id) {
      await handleFullOrPartialRefund({
        provider: 'razorpay',
        providerPaymentId: String(refundEntity.payment_id),
        refundedAmountMinor: Number(refundEntity.amount ?? 0),
      });
    } else if (
      (eventType === 'subscription.cancelled' || eventType === 'subscription.halted') &&
      subEntity.id
    ) {
      const sub = await Subscription.findOne({
        provider: 'razorpay',
        providerSubscriptionId: String(subEntity.id),
      }).exec();
      if (sub) {
        if (eventType === 'subscription.cancelled') {
          await cancelUserSubscription(String(sub.userId), true);
        } else {
          sub.status = 'past_due';
          await sub.save();
        }
      }
    }

    await markWebhookProcessed('razorpay', eventId);
    return { ok: true, status: 200, duplicate: false };
  } catch (err) {
    await markWebhookFailed('razorpay', eventId, err);
    return { ok: false, status: 500, reason: 'Webhook processing failed; retryable.' };
  }
}

export async function getAdminBillingOverview() {
  const [subByPlan, revenueByCurrency, failedCount, recentTransactions] =
    await Promise.all([
      Subscription.aggregate<{ _id: string; count: number }>([
        { $match: { status: 'active' } },
        { $group: { _id: '$planId', count: { $sum: 1 } } },
      ]).exec(),
      PaymentTransaction.aggregate<{ _id: string; totalMinor: number; count: number }>([
        { $match: { status: 'succeeded' } },
        {
          $group: {
            _id: '$currency',
            totalMinor: { $sum: '$amountMinor' },
            count: { $sum: 1 },
          },
        },
      ]).exec(),
      PaymentTransaction.countDocuments({ status: 'failed' }).exec(),
      PaymentTransaction.find({})
        .sort({ createdAt: -1 })
        .limit(20)
        .select('ownerId provider planId currency amountMinor status invoiceNumber createdAt')
        .lean()
        .exec(),
    ]);

  return {
    activeSubscriptionsByPlan: subByPlan.map((s) => ({
      planId: s._id,
      count: s.count,
    })),
    revenueByCurrency: revenueByCurrency.map((r) => ({
      currency: r._id,
      totalMinor: r.totalMinor,
      count: r.count,
    })),
    failedPayments: failedCount,
    recentTransactions: recentTransactions.map((t) => ({
      id: String(t._id),
      ownerId: t.ownerId,
      provider: t.provider,
      planId: t.planId,
      currency: t.currency,
      amountMinor: t.amountMinor,
      status: t.status,
      invoiceNumber: t.invoiceNumber ?? '',
      createdAt: t.createdAt.toISOString(),
    })),
  };
}
