'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Receipt,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import type { PlanQuota } from '@/lib/entitlements';

interface RazorpayCheckoutResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, cb: (resp: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

interface BillingDashboardProps {
  plans: PlanQuota[];
  canManageQr: boolean;
  isEnvAdmin: boolean;
}

interface BillingStatusResponse {
  plan: PlanQuota;
  usage: {
    qrCodes: { currentCount: number; limit: number };
    monthlyScans: { currentScans: number; limit: number };
  };
  subscription: {
    id: string;
    planId: string;
    billingInterval: string;
    provider: string;
    status: string;
    currency: string;
    amountMinor: number;
    currentPeriodEnd: string;
    cancelAtPeriodEnd: boolean;
  } | null;
  transactions: {
    id: string;
    provider: string;
    planId: string;
    billingInterval: string;
    currency: string;
    amountMinor: number;
    status: string;
    invoiceNumber: string;
    failureReason: string;
    createdAt: string;
  }[];
  providers: {
    stripeConfigured: boolean;
    razorpayConfigured: boolean;
  };
}

export function BillingDashboard({
  plans,
  canManageQr,
  isEnvAdmin,
}: BillingDashboardProps) {
  const [status, setStatus] = useState<BillingStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [interval, setInterval] = useState<'monthly' | 'yearly'>('monthly');
  const [processingPlan, setProcessingPlan] = useState<string | null>(null);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [canceling, setCanceling] = useState(false);

  const loadStatus = useCallback(async () => {
    if (!canManageQr) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/billing/status', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not load billing status.');
        return;
      }
      setStatus(data);
    } catch {
      setError('Network error loading billing status.');
    } finally {
      setLoading(false);
    }
  }, [canManageQr]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  async function handleCheckout(
    planId: 'starter' | 'pro' | 'business',
    provider: 'stripe' | 'razorpay'
  ) {
    if (processingPlan) return;
    setError(null);
    setInfo(null);
    setProcessingPlan(`${planId}:${provider}`);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId, billingInterval: interval, provider }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to start checkout.');
        setProcessingPlan(null);
        return;
      }
      if (data.provider === 'stripe' && data.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }
      if (data.provider === 'razorpay' && data.orderId && data.keyId) {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          setError('Could not load Razorpay Checkout script. Please try again.');
          setProcessingPlan(null);
          return;
        }

        const rzp = new window.Razorpay({
          key: data.keyId,
          amount: data.amountMinor,
          currency: data.currency,
          name: 'Qrazora',
          description: `${planId.toUpperCase()} Plan (${interval})`,
          order_id: data.orderId,
          theme: { color: '#2457D6' },
          handler: async (response: RazorpayCheckoutResponse) => {
            try {
              const verifyRes = await fetch('/api/billing/razorpay/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  orderId: response.razorpay_order_id,
                  paymentId: response.razorpay_payment_id,
                  signature: response.razorpay_signature,
                }),
              });
              const verifyData = await verifyRes.json();
              if (!verifyRes.ok) {
                setError(verifyData.error || 'Payment verification failed.');
              } else {
                setInfo('Payment verified and subscription activated!');
                await loadStatus();
              }
            } catch {
              setError('Network error verifying payment.');
            } finally {
              setProcessingPlan(null);
            }
          },
          modal: {
            ondismiss: () => {
              setInfo('Checkout was canceled.');
              setProcessingPlan(null);
            },
          },
        });

        rzp.on('payment.failed', (resp) => {
          setError(resp?.error?.description || 'Razorpay payment failed.');
          setProcessingPlan(null);
        });
        rzp.open();
        return;
      }
      setProcessingPlan(null);
    } catch {
      setError('Network error initiating checkout.');
      setProcessingPlan(null);
    }
  }

  async function handleCancelSubscription(immediate: boolean) {
    setError(null);
    setInfo(null);
    setCanceling(true);
    try {
      const res = await fetch('/api/billing/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ immediate }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not cancel subscription.');
        return;
      }
      setConfirmCancelOpen(false);
      setInfo(
        immediate
          ? 'Subscription canceled and downgraded to Free.'
          : 'Subscription will cancel at the end of the current billing period.'
      );
      await loadStatus();
    } catch {
      setError('Network error canceling subscription.');
    } finally {
      setCanceling(false);
    }
  }

  function formatMinor(amountMinor: number, currency: string) {
    if (amountMinor === 0) return currency === 'INR' ? '₹0' : '$0';
    const major = amountMinor / 100;
    if (currency === 'INR') {
      return `₹${major.toLocaleString('en-IN')}`;
    }
    return `$${major.toLocaleString('en-US', {
      minimumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })}`;
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-[#17243A] sm:text-3xl">
          Billing & Subscription
        </h1>
        <p className="mt-1 text-sm text-[#17243A]/65">
          Manage your Qrazora plan, payment methods, and invoice history.
        </p>
      </div>

      {error && (
        <div className="mb-6 flex items-center gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {info && (
        <div className="mb-6 flex items-center gap-2.5 rounded-2xl border border-[#13A895]/30 bg-[#E6F7EF] px-4 py-3 text-sm text-[#17243A]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#13A895]" />
          <span>{info}</span>
        </div>
      )}

      {!canManageQr ? (
        <div className="saas-card rounded-2xl p-10 text-center text-sm text-[#17243A]/75">
          Verify your email address to manage billing and subscriptions.
        </div>
      ) : loading || !status ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#17243A]/60">
          <RefreshCw className="h-4 w-4 animate-spin text-[#2457D6]" />
          <span>Loading billing details...</span>
        </div>
      ) : (
        <div className="space-y-8">
          <section className="saas-card rounded-2xl p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2457D6]/10 text-[#2457D6]">
                    <CreditCard className="h-4 w-4" />
                  </div>
                  <h2 className="text-lg font-semibold text-[#17243A]">
                    Current Plan: {status.plan.label}
                  </h2>
                </div>
                {status.subscription && (
                  <p className="mt-1 text-xs text-[#17243A]/65">
                    Status:{' '}
                    <strong className="text-[#2457D6]">{status.subscription.status}</strong> •
                    Renews {new Date(status.subscription.currentPeriodEnd).toLocaleDateString()}
                    {status.subscription.cancelAtPeriodEnd && ' (Cancels at period end)'}
                  </p>
                )}
              </div>

              {status.subscription && status.subscription.status === 'active' && !isEnvAdmin && (
                <button
                  type="button"
                  onClick={() => setConfirmCancelOpen(true)}
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-600 hover:bg-red-100"
                >
                  Cancel Subscription
                </button>
              )}
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-4">
                <div className="flex justify-between text-xs text-[#17243A]/75">
                  <span>Dynamic QR Codes</span>
                  <span className="font-mono font-semibold text-[#2457D6]">
                    {status.usage.qrCodes.currentCount} / {status.usage.qrCodes.limit}
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E8EDF5]">
                  <div
                    className="h-full bg-[#2457D6]"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (status.usage.qrCodes.currentCount /
                            Math.max(1, status.usage.qrCodes.limit)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-4">
                <div className="flex justify-between text-xs text-[#17243A]/75">
                  <span>Monthly Scans</span>
                  <span className="font-mono font-semibold text-[#13A895]">
                    {status.usage.monthlyScans.currentScans.toLocaleString()} /{' '}
                    {status.usage.monthlyScans.limit.toLocaleString()}
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E8EDF5]">
                  <div
                    className="h-full bg-[#13A895]"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (status.usage.monthlyScans.currentScans /
                            Math.max(1, status.usage.monthlyScans.limit)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </section>

          {!isEnvAdmin && (
            <section className="saas-card rounded-2xl p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-[#17243A]">
                  Upgrade or Change Plan
                </h2>
                <div className="inline-flex rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setInterval('monthly')}
                    className={`rounded-lg px-3 py-1.5 font-medium ${
                      interval === 'monthly'
                        ? 'bg-[#2457D6] text-white'
                        : 'text-[#17243A]/75'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setInterval('yearly')}
                    className={`rounded-lg px-3 py-1.5 font-medium ${
                      interval === 'yearly'
                        ? 'bg-[#2457D6] text-white'
                        : 'text-[#17243A]/75'
                    }`}
                  >
                    Yearly
                  </button>
                </div>
              </div>

              {(!status.providers.stripeConfigured || !status.providers.razorpayConfigured) && (
                <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#F59E0B]/30 bg-[#FFF3DF] px-4 py-3 text-xs text-[#17243A]">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                  <span>
                    Sandbox gateway status: Stripe{' '}
                    <strong>{status.providers.stripeConfigured ? 'Ready' : 'Not Configured'}</strong>{' '}
                    • Razorpay{' '}
                    <strong>{status.providers.razorpayConfigured ? 'Ready' : 'Not Configured'}</strong>.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {plans
                  .filter((p) => p.planId !== 'free')
                  .map((plan) => {
                    const isCurrent = status.plan.planId === plan.planId;
                    const usdMinor =
                      interval === 'yearly'
                        ? plan.pricing.USD.yearlyMinor
                        : plan.pricing.USD.monthlyMinor;
                    const inrMinor =
                      interval === 'yearly'
                        ? plan.pricing.INR.yearlyMinor
                        : plan.pricing.INR.monthlyMinor;

                    return (
                      <div
                        key={plan.planId}
                        className="flex flex-col justify-between rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-5"
                      >
                        <div>
                          <div className="text-base font-bold text-[#17243A]">
                            {plan.label}
                          </div>
                          <div className="mt-1 text-xs text-[#17243A]/60">
                            {plan.maxQrCodes.toLocaleString()} QRs •{' '}
                            {plan.maxMonthlyScans.toLocaleString()} scans/mo
                          </div>
                          <div className="mt-3 font-mono text-sm font-semibold text-[#2457D6]">
                            {formatMinor(inrMinor, 'INR')} / {formatMinor(usdMinor, 'USD')}
                          </div>
                        </div>

                        <div className="mt-4 space-y-2">
                          <button
                            type="button"
                            disabled={
                              isCurrent || processingPlan === `${plan.planId}:razorpay`
                            }
                            onClick={() =>
                              handleCheckout(
                                plan.planId as 'starter' | 'pro' | 'business',
                                'razorpay'
                              )
                            }
                            className="saas-btn-primary w-full rounded-xl py-2 text-xs disabled:opacity-40"
                          >
                            {isCurrent ? 'Current Plan' : 'Pay with Razorpay (INR)'}
                          </button>
                          <button
                            type="button"
                            disabled={
                              isCurrent || processingPlan === `${plan.planId}:stripe`
                            }
                            onClick={() =>
                              handleCheckout(
                                plan.planId as 'starter' | 'pro' | 'business',
                                'stripe'
                              )
                            }
                            className="saas-btn-secondary w-full rounded-xl py-2 text-xs text-[#2457D6] disabled:opacity-40"
                          >
                            Pay with Stripe (USD)
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </section>
          )}

          <section className="saas-card rounded-2xl p-6">
            <div className="mb-4 flex items-center gap-2">
              <Receipt className="h-5 w-5 text-[#2457D6]" />
              <h2 className="text-lg font-semibold text-[#17243A]">
                Billing & Invoice History
              </h2>
            </div>

            {status.transactions.length === 0 ? (
              <p className="text-xs text-[#17243A]/55">No payment transactions yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E8EDF5] text-[#17243A]/60">
                    <tr>
                      <th className="py-2 pr-4">Invoice</th>
                      <th className="py-2 pr-4">Plan</th>
                      <th className="py-2 pr-4">Provider</th>
                      <th className="py-2 pr-4">Amount</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EDF5]">
                    {status.transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-2.5 pr-4 font-mono font-medium text-[#2457D6]">
                          {tx.invoiceNumber || '—'}
                        </td>
                        <td className="py-2.5 pr-4 uppercase">{tx.planId}</td>
                        <td className="py-2.5 pr-4 capitalize">{tx.provider}</td>
                        <td className="py-2.5 pr-4 font-mono">
                          {formatMinor(tx.amountMinor, tx.currency)}
                        </td>
                        <td className="py-2.5 pr-4 capitalize">{tx.status}</td>
                        <td className="py-2.5 text-[#17243A]/65">
                          {new Date(tx.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {confirmCancelOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17243A]/45 p-4 backdrop-blur-xs">
          <div className="saas-card w-full max-w-md rounded-2xl p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-[#17243A]">
              Cancel Subscription?
            </h3>
            <p className="mt-2 text-sm text-[#17243A]/70">
              Choose whether to cancel at the end of your billing period or downgrade to Free immediately.
            </p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                disabled={canceling}
                onClick={() => handleCancelSubscription(false)}
                className="saas-btn-primary rounded-xl py-2.5 text-xs"
              >
                Cancel at Period End
              </button>
              <button
                type="button"
                disabled={canceling}
                onClick={() => handleCancelSubscription(true)}
                className="rounded-xl border border-red-200 bg-red-50 py-2.5 text-xs font-semibold text-red-600 hover:bg-red-100"
              >
                Downgrade to Free Immediately
              </button>
              <button
                type="button"
                onClick={() => setConfirmCancelOpen(false)}
                className="saas-btn-secondary rounded-xl py-2 text-xs"
              >
                Keep Subscription
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
