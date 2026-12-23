'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Minus,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { PlanQuota } from '@/lib/entitlements';
import { SaasBadge, SaasCard } from '@/components/ui/SaasPrimitives';

interface PricingViewProps {
  plans: PlanQuota[];
  isAuthenticated: boolean;
  currentPlanId?: string;
  providers?: {
    stripeConfigured: boolean;
    razorpayConfigured: boolean;
  };
}

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'What is a dynamic QR code?',
    answer:
      'A dynamic QR code points to a permanent Qrazora short link (/r/shortCode) that redirects visitors to your destination. Because the QR image encodes the short link rather than the final URL, you can update the destination, pause or resume the code, and track scan analytics anytime.',
  },
  {
    question: 'Can I edit a QR destination after printing?',
    answer:
      'Yes. For every dynamic QR code, the short code stays permanent after printing. You can edit the target URL, vCard details, Wi-Fi config, or multi-link page from your dashboard or QR Studio without reprinting.',
  },
  {
    question: 'What happens when I reach my monthly scan limit?',
    answer:
      'Your existing QR codes never stop redirecting visitors. Under Qrazora’s scan quota policy, redirects remain active while detailed scan analytics recording pauses until your monthly quota resets or you upgrade your plan.',
  },
  {
    question: 'Can I cancel my subscription?',
    answer:
      'Yes. You can cancel a paid subscription anytime from your Billing dashboard. Your plan remains active until the end of the current billing period, after which your account transitions to the Free plan.',
  },
  {
    question: 'Are static QR codes free?',
    answer:
      'Yes. You can create, customize, and export static QR codes as PNG, SVG, or print-ready sheets directly in QR Studio for free. Static QR codes encode data directly and do not include dynamic editing or scan analytics.',
  },
  {
    question: 'Can I upgrade my plan later?',
    answer:
      'Yes. You can upgrade from Free to Starter, Pro, or Business at any time from your Billing dashboard. All of your existing QR codes, folders, and historical scan analytics stay intact.',
  },
  {
    question: 'Does my QR code stop working if my subscription expires?',
    answer:
      'No. Existing dynamic QR short links continue redirecting visitors. If your subscription expires and reverts to the Free plan, Free-tier limits apply to creating new dynamic QR codes and analytics history retention.',
  },
];

export function PricingView({
  plans,
  isAuthenticated,
  currentPlanId,
  providers,
}: PricingViewProps) {
  const [interval, setInterval] = useState<'monthly' | 'yearly'>('monthly');
  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  function formatMinor(minor: number): string {
    if (minor === 0) return currency === 'INR' ? '₹0' : '$0';
    const major = minor / 100;
    if (currency === 'INR') {
      return `₹${major.toLocaleString('en-IN')}`;
    }
    return `$${major.toLocaleString('en-US', {
      minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })}`;
  }

  function formatPlanPrice(plan: PlanQuota): string {
    const minor =
      interval === 'yearly'
        ? plan.pricing[currency].yearlyMinor
        : plan.pricing[currency].monthlyMinor;
    return formatMinor(minor);
  }

  function formatAnnualSavings(plan: PlanQuota): string | null {
    const monthly = plan.pricing[currency].monthlyMinor;
    const yearly = plan.pricing[currency].yearlyMinor;
    if (monthly <= 0 || yearly <= 0) return null;
    const saved = monthly * 12 - yearly;
    if (saved <= 0) return null;
    return `Save ${formatMinor(saved)}/yr (2 months free)`;
  }

  const anyProviderConfigured = Boolean(
    providers?.stripeConfigured || providers?.razorpayConfigured
  );

  const comparisonRows: Array<{
    label: string;
    values: (plan: PlanQuota) => string | boolean;
  }> = [
    {
      label: 'Dynamic QR codes',
      values: (plan) => plan.maxQrCodes.toLocaleString('en-US'),
    },
    {
      label: 'Static QR codes',
      values: () => 'Unlimited (client-side)',
    },
    {
      label: 'Monthly scan allowance',
      values: (plan) => `${plan.maxMonthlyScans.toLocaleString('en-US')}/mo`,
    },
    {
      label: 'QR customization (colors, gradients, frames)',
      values: () => true,
    },
    {
      label: 'Folders & organization',
      values: () => true,
    },
    {
      label: 'Analytics retention',
      values: (plan) => `${plan.analyticsRetentionDays} days`,
    },
    {
      label: 'CSV analytics export',
      values: (plan) => plan.allowCsvExport,
    },
    {
      label: 'QR types (URL, vCard, Wi-Fi, WhatsApp, UPI, etc.)',
      values: () => 'All 10 types',
    },
    {
      label: 'Multi-link QR pages',
      values: () => true,
    },
    {
      label: 'Logo upload (PNG, JPEG, WebP, SVG)',
      values: () => true,
    },
    {
      label: 'Expiration, scan limits & password lock',
      values: (plan) => plan.allowAdvancedControls,
    },
    {
      label: 'Account management & security settings',
      values: () => true,
    },
    {
      label: 'Support',
      values: () => 'Self-serve docs & account support',
    },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      {/* Hero */}
      <section className="text-center">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#E8EDF5] bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-semibold text-[#13A895] shadow-2xs">
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span>Make Every Scan Count • INR (Razorpay) & USD (Stripe)</span>
        </div>
        <h1 className="font-heading text-3xl font-bold tracking-tight text-[#17243A] sm:text-5xl">
          Simple pricing. Powerful QR experiences.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-[#66758A] sm:text-base">
          Launch dynamic QR codes with editable destinations, custom branding, and real-time scan analytics. Start free and scale as your campaigns grow.
        </p>

        {/* Billing Interval & Currency Switches */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <div
            role="group"
            aria-label="Billing interval"
            className="inline-flex rounded-xl border border-[#E8EDF5] bg-[#FFFFFF] p-1 text-xs shadow-2xs"
          >
            <button
              type="button"
              onClick={() => setInterval('monthly')}
              aria-pressed={interval === 'monthly'}
              className={`rounded-lg px-4 py-2 font-semibold transition-colors ${
                interval === 'monthly'
                  ? 'bg-[#2457D6] text-white'
                  : 'text-[#66758A] hover:text-[#17243A]'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setInterval('yearly')}
              aria-pressed={interval === 'yearly'}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 font-semibold transition-colors ${
                interval === 'yearly'
                  ? 'bg-[#2457D6] text-white'
                  : 'text-[#66758A] hover:text-[#17243A]'
              }`}
            >
              <span>Annual</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  interval === 'yearly'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#E6F7EF] text-[#13A895]'
                }`}
              >
                2 months free
              </span>
            </button>
          </div>

          <div
            role="group"
            aria-label="Currency"
            className="inline-flex rounded-xl border border-[#E8EDF5] bg-[#FFFFFF] p-1 text-xs shadow-2xs"
          >
            <button
              type="button"
              onClick={() => setCurrency('INR')}
              aria-pressed={currency === 'INR'}
              className={`rounded-lg px-3.5 py-2 font-semibold transition-colors ${
                currency === 'INR'
                  ? 'bg-[#2457D6] text-white'
                  : 'text-[#66758A] hover:text-[#17243A]'
              }`}
            >
              INR (₹)
            </button>
            <button
              type="button"
              onClick={() => setCurrency('USD')}
              aria-pressed={currency === 'USD'}
              className={`rounded-lg px-3.5 py-2 font-semibold transition-colors ${
                currency === 'USD'
                  ? 'bg-[#2457D6] text-white'
                  : 'text-[#66758A] hover:text-[#17243A]'
              }`}
            >
              USD ($)
            </button>
          </div>
        </div>
      </section>

      {/* Four Responsive Plan Cards */}
      <section aria-label="Pricing plans" className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
        {plans.map((plan) => {
          const isPro = plan.planId === 'pro';
          const isCurrent = currentPlanId === plan.planId;
          const savingsText = interval === 'yearly' ? formatAnnualSavings(plan) : null;
          const ctaHref = isCurrent
            ? '/dashboard/billing'
            : isAuthenticated
              ? '/dashboard/billing'
              : '/signup';

          return (
            <SaasCard
              key={plan.planId}
              className={`relative flex flex-col justify-between ${
                isPro ? 'border-[#2457D6] ring-2 ring-[#2457D6]/15 shadow-md' : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-heading text-lg font-bold text-[#17243A]">
                    {plan.label}
                  </h2>
                  {isPro && <SaasBadge tone="primary">Most Popular</SaasBadge>}
                </div>
                <p className="mt-1.5 min-h-[36px] text-xs leading-relaxed text-[#66758A]">
                  {plan.description}
                </p>

                <div className="mt-5">
                  <div className="flex items-baseline gap-1">
                    <span className="font-heading text-3xl font-bold text-[#17243A]">
                      {formatPlanPrice(plan)}
                    </span>
                    <span className="text-xs font-medium text-[#66758A]">
                      /{interval === 'yearly' ? 'year' : 'month'}
                    </span>
                  </div>
                  <div className="mt-1.5 min-h-[18px]">
                    {savingsText ? (
                      <span className="inline-block rounded-md bg-[#E6F7EF] px-2 py-0.5 text-[11px] font-semibold text-[#13A895]">
                        {savingsText}
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#66758A]">
                        {plan.planId === 'free'
                          ? 'No credit card required'
                          : interval === 'monthly'
                            ? 'Billed monthly'
                            : 'Free forever'}
                      </span>
                    )}
                  </div>
                </div>

                <ul className="mt-6 space-y-2.5 border-t border-[#E8EDF5] pt-5 text-xs text-[#17243A]">
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 shrink-0 text-[#13A895]" />
                    <span>
                      <strong>{plan.maxQrCodes.toLocaleString('en-US')}</strong> Dynamic QR codes
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 shrink-0 text-[#13A895]" />
                    <span>
                      <strong>{plan.maxMonthlyScans.toLocaleString('en-US')}</strong> scans/month
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 shrink-0 text-[#13A895]" />
                    <span>{plan.analyticsRetentionDays}-day analytics retention</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 shrink-0 text-[#13A895]" />
                    <span>Custom colors, frames & logo upload</span>
                  </li>
                  <li className="flex items-center gap-2">
                    {plan.allowCsvExport ? (
                      <Check className="h-4 w-4 shrink-0 text-[#13A895]" />
                    ) : (
                      <Minus className="h-4 w-4 shrink-0 text-[#66758A]/40" />
                    )}
                    <span className={plan.allowCsvExport ? '' : 'text-[#66758A]'}>
                      CSV analytics export
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    {plan.allowAdvancedControls ? (
                      <Check className="h-4 w-4 shrink-0 text-[#13A895]" />
                    ) : (
                      <Minus className="h-4 w-4 shrink-0 text-[#66758A]/40" />
                    )}
                    <span className={plan.allowAdvancedControls ? '' : 'text-[#66758A]'}>
                      Expiration, scan limits & password lock
                    </span>
                  </li>
                </ul>
              </div>

              <div className="mt-6 pt-2">
                {isCurrent ? (
                  <Link
                    href="/dashboard/billing"
                    className="block w-full rounded-xl border border-[#2457D6]/30 bg-[#2457D6]/10 py-2.5 text-center text-xs font-semibold text-[#2457D6]"
                  >
                    Current Plan
                  </Link>
                ) : (
                  <Link
                    href={ctaHref}
                    className={`block w-full py-2.5 text-center text-xs font-semibold ${
                      isPro ? 'saas-btn-primary' : 'saas-btn-secondary'
                    }`}
                  >
                    {plan.planId === 'free'
                      ? 'Start for Free'
                      : isAuthenticated
                        ? `Upgrade to ${plan.label}`
                        : `Choose ${plan.label}`}
                  </Link>
                )}
              </div>
            </SaasCard>
          );
        })}
      </section>

      {!anyProviderConfigured && (
        <div className="mt-6 flex items-center justify-center gap-2 rounded-xl border border-[#E8EDF5] bg-[#FFFFFF] px-4 py-3 text-center text-xs text-[#66758A]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#13A895]" />
          <span>
            Paid plan checkouts activate in your Billing dashboard once Stripe or Razorpay credentials are configured for this environment.
          </span>
        </div>
      )}

      {/* Feature Comparison Table */}
      <section className="mt-16" aria-labelledby="comparison-heading">
        <div className="text-center">
          <h2
            id="comparison-heading"
            className="font-heading text-2xl font-bold tracking-tight text-[#17243A] sm:text-3xl"
          >
            Compare plan features
          </h2>
          <p className="mt-2 text-sm text-[#66758A]">
            Every tier includes Qrazora’s fast redirect engine and all 10 QR code formats.
          </p>
        </div>

        <SaasCard padding="none" className="mt-8 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#E8EDF5] bg-[#F7F8FC]">
                  <th className="px-5 py-4 font-heading font-semibold text-[#17243A]">
                    Feature
                  </th>
                  {plans.map((plan) => (
                    <th
                      key={plan.planId}
                      className={`px-4 py-4 text-center font-heading font-semibold ${
                        plan.planId === 'pro' ? 'text-[#2457D6]' : 'text-[#17243A]'
                      }`}
                    >
                      {plan.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EDF5]">
                {comparisonRows.map((row) => (
                  <tr key={row.label} className="hover:bg-[#F7F8FC]/60">
                    <td className="px-5 py-3.5 font-medium text-[#17243A]">
                      {row.label}
                    </td>
                    {plans.map((plan) => {
                      const val = row.values(plan);
                      return (
                        <td
                          key={`${row.label}-${plan.planId}`}
                          className={`px-4 py-3.5 text-center ${
                            plan.planId === 'pro' ? 'bg-[#2457D6]/[0.02]' : ''
                          }`}
                        >
                          {typeof val === 'boolean' ? (
                            val ? (
                              <span className="inline-flex items-center justify-center rounded-full bg-[#E6F7EF] p-1 text-[#13A895]">
                                <Check className="h-3.5 w-3.5" aria-label="Included" />
                              </span>
                            ) : (
                              <span className="inline-flex items-center justify-center text-[#66758A]/50">
                                <Minus className="h-3.5 w-3.5" aria-label="Not included" />
                              </span>
                            )
                          ) : (
                            <span className="font-medium text-[#17243A]">{val}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SaasCard>
      </section>

      {/* FAQ Accordion */}
      <section className="mx-auto mt-16 max-w-3xl" aria-labelledby="faq-heading">
        <div className="text-center">
          <h2
            id="faq-heading"
            className="font-heading text-2xl font-bold tracking-tight text-[#17243A] sm:text-3xl"
          >
            Frequently asked questions
          </h2>
          <p className="mt-2 text-sm text-[#66758A]">
            Clear answers on dynamic QR codes, scan quotas, and billing.
          </p>
        </div>

        <div className="mt-8 space-y-3">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIndex === idx;
            return (
              <div
                key={item.question}
                className="rounded-2xl border border-[#E8EDF5] bg-[#FFFFFF] shadow-2xs transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                >
                  <span className="font-heading text-sm font-semibold text-[#17243A] sm:text-base">
                    {item.question}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#66758A] transition-transform ${
                      isOpen ? 'rotate-180 text-[#2457D6]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="border-t border-[#E8EDF5] px-5 py-4 text-xs leading-relaxed text-[#66758A] sm:text-sm">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Final CTA */}
      <section className="mt-16">
        <SaasCard
          padding="lg"
          className="flex flex-col items-center justify-between gap-6 border-[#E8EDF5] bg-[#FFFFFF] text-center sm:flex-row sm:text-left"
        >
          <div>
            <h2 className="font-heading text-2xl font-bold text-[#17243A]">
              Start creating QR codes for free.
            </h2>
            <p className="mt-1.5 text-sm text-[#66758A]">
              Create static QR codes immediately in QR Studio or sign up to manage dynamic campaigns.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 shrink-0">
            <Link
              href={isAuthenticated ? '/dashboard' : '/signup'}
              className="saas-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm"
            >
              <span>{isAuthenticated ? 'Go to Dashboard' : 'Create Free Account'}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/"
              className="saas-btn-secondary inline-flex items-center gap-2 px-5 py-2.5 text-sm"
            >
              <span>Open QR Studio</span>
            </Link>
          </div>
        </SaasCard>
      </section>
    </div>
  );
}
