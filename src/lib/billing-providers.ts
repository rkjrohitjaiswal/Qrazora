import { createHmac, timingSafeEqual } from 'crypto';
import type { BillingCurrency, BillingInterval } from '@/models/Subscription';
import type { PlanId } from '@/models/User';

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

export function isRazorpayConfigured(): boolean {
  return Boolean(
    process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()
  );
}

function safeHexEqual(aHex: string, bHex: string): boolean {
  if (!aHex || !bHex || aHex.length !== bHex.length) return false;
  try {
    return timingSafeEqual(Buffer.from(aHex, 'hex'), Buffer.from(bHex, 'hex'));
  } catch {
    return false;
  }
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret?: string,
  toleranceSeconds = 300
): boolean {
  const webhookSecret = (secret ?? process.env.STRIPE_WEBHOOK_SECRET ?? '').trim();
  if (!webhookSecret || !signatureHeader) return false;

  const parts = signatureHeader.split(',').map((p) => p.trim());
  let timestamp = '';
  const signatures: string[] = [];

  for (const part of parts) {
    const [key, val] = part.split('=');
    if (key === 't' && val) timestamp = val;
    if (key === 'v1' && val) signatures.push(val);
  }

  const tsNum = Number(timestamp);
  if (!timestamp || Number.isNaN(tsNum) || signatures.length === 0) return false;

  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - tsNum);
  if (ageSeconds > toleranceSeconds) return false;

  const expected = createHmac('sha256', webhookSecret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');

  return signatures.some((sig) => safeHexEqual(sig, expected));
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret?: string
): boolean {
  const webhookSecret = (secret ?? process.env.RAZORPAY_WEBHOOK_SECRET ?? '').trim();
  if (!webhookSecret || !signatureHeader) return false;

  const expected = createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  return safeHexEqual(signatureHeader.trim(), expected);
}

export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  secret?: string;
}): boolean {
  const keySecret = (params.secret ?? process.env.RAZORPAY_KEY_SECRET ?? '').trim();
  if (!keySecret || !params.orderId || !params.paymentId || !params.signature) {
    return false;
  }

  const expected = createHmac('sha256', keySecret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest('hex');

  return safeHexEqual(params.signature.trim(), expected);
}

export async function createStripeCheckoutSession(params: {
  userId: string;
  email: string;
  planId: PlanId;
  planLabel: string;
  interval: BillingInterval;
  amountMinor: number;
  successUrl: string;
  cancelUrl: string;
}): Promise<
  | { configured: true; sessionId: string; checkoutUrl: string }
  | { configured: false; reason: string }
> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    return {
      configured: false,
      reason: 'Stripe is not configured (set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET).',
    };
  }

  const form = new URLSearchParams({
    mode: 'subscription',
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
    customer_email: params.email,
    'metadata[userId]': params.userId,
    'metadata[planId]': params.planId,
    'metadata[interval]': params.interval,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'usd',
    'line_items[0][price_data][unit_amount]': String(params.amountMinor),
    'line_items[0][price_data][product_data][name]': `Qrazora ${params.planLabel} (${params.interval})`,
    'line_items[0][price_data][recurring][interval]':
      params.interval === 'yearly' ? 'year' : 'month',
  });

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  if (!res.ok) {
    throw new Error(`Stripe checkout creation failed (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as { id: string; url: string };
  return {
    configured: true,
    sessionId: data.id,
    checkoutUrl: data.url,
  };
}

export async function createRazorpayOrder(params: {
  userId: string;
  planId: PlanId;
  interval: BillingInterval;
  amountMinor: number;
  currency: BillingCurrency;
}): Promise<
  | { configured: true; orderId: string; keyId: string; amountMinor: number; currency: string }
  | { configured: false; reason: string }
> {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    return {
      configured: false,
      reason:
        'Razorpay is not configured (set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET).',
    };
  }

  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: params.amountMinor,
      currency: params.currency,
      receipt: `qrz_${params.userId.slice(-8)}_${Date.now()}`,
      notes: {
        userId: params.userId,
        planId: params.planId,
        interval: params.interval,
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Razorpay order creation failed (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as { id: string; amount: number; currency: string };
  return {
    configured: true,
    orderId: data.id,
    keyId,
    amountMinor: data.amount,
    currency: data.currency,
  };
}
