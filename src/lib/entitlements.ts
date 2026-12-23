import { QrCode } from '@/models/QrCode';
import { ScanDailyStat } from '@/models/ScanDailyStat';
import type { PlanId } from '@/models/User';
import type { BillingCurrency, BillingInterval } from '@/models/Subscription';

export interface PlanQuota {
  planId: PlanId;
  label: string;
  description: string;
  maxQrCodes: number;
  maxMonthlyScans: number;
  allowAdvancedControls: boolean;
  analyticsRetentionDays: number;
  allowCsvExport: boolean;
  pricing: {
    USD: { monthlyMinor: number; yearlyMinor: number };
    INR: { monthlyMinor: number; yearlyMinor: number };
  };
}

const PLAN_QUOTAS: Record<PlanId, PlanQuota> = {
  free: {
    planId: 'free',
    label: 'Free',
    description: 'For personal visiting cards and quick testing.',
    maxQrCodes: 5,
    maxMonthlyScans: 1000,
    allowAdvancedControls: false,
    analyticsRetentionDays: 14,
    allowCsvExport: false,
    pricing: {
      USD: { monthlyMinor: 0, yearlyMinor: 0 },
      INR: { monthlyMinor: 0, yearlyMinor: 0 },
    },
  },
  starter: {
    planId: 'starter',
    label: 'Starter',
    description: 'For creators and freelancers scaling dynamic links.',
    maxQrCodes: 25,
    maxMonthlyScans: 10_000,
    allowAdvancedControls: true,
    analyticsRetentionDays: 90,
    allowCsvExport: true,
    pricing: {
      USD: { monthlyMinor: 299, yearlyMinor: 2990 },
      INR: { monthlyMinor: 19900, yearlyMinor: 199000 },
    },
  },
  pro: {
    planId: 'pro',
    label: 'Pro',
    description: 'For growing brands needing deep analytics and exports.',
    maxQrCodes: 100,
    maxMonthlyScans: 50_000,
    allowAdvancedControls: true,
    analyticsRetentionDays: 365,
    allowCsvExport: true,
    pricing: {
      USD: { monthlyMinor: 599, yearlyMinor: 5990 },
      INR: { monthlyMinor: 49900, yearlyMinor: 499000 },
    },
  },
  business: {
    planId: 'business',
    label: 'Business',
    description: 'For high-volume teams and enterprise campaigns.',
    maxQrCodes: 2500,
    maxMonthlyScans: 500_000,
    allowAdvancedControls: true,
    analyticsRetentionDays: 1095,
    allowCsvExport: true,
    pricing: {
      USD: { monthlyMinor: 1199, yearlyMinor: 11990 },
      INR: { monthlyMinor: 99900, yearlyMinor: 999000 },
    },
  },
};

export function getPlanQuota(planId: PlanId = 'free'): PlanQuota {
  return PLAN_QUOTAS[planId] ?? PLAN_QUOTAS.free;
}

export function listAllPlans(): PlanQuota[] {
  return [
    PLAN_QUOTAS.free,
    PLAN_QUOTAS.starter,
    PLAN_QUOTAS.pro,
    PLAN_QUOTAS.business,
  ];
}

export function getServerPlanAmountMinor(
  planId: PlanId,
  interval: BillingInterval,
  currency: BillingCurrency
): number {
  const plan = getPlanQuota(planId);
  return interval === 'yearly'
    ? plan.pricing[currency].yearlyMinor
    : plan.pricing[currency].monthlyMinor;
}

export async function checkQrCreationQuota(
  ownerId: string,
  planId: PlanId
): Promise<{ allowed: boolean; currentCount: number; limit: number }> {
  const quota = getPlanQuota(planId);
  const currentCount = await QrCode.countDocuments({ ownerId }).exec();
  return {
    allowed: currentCount < quota.maxQrCodes,
    currentCount,
    limit: quota.maxQrCodes,
  };
}

export async function checkMonthlyScanQuota(
  ownerId: string,
  planId: PlanId,
  freePlanLimitOverride?: number
): Promise<{ allowed: boolean; currentScans: number; limit: number }> {
  const quota = getPlanQuota(planId);
  const effectiveLimit =
    planId === 'free' && typeof freePlanLimitOverride === 'number'
      ? freePlanLimitOverride
      : quota.maxMonthlyScans;
  const now = new Date();
  const monthPrefix = now.toISOString().slice(0, 7); // YYYY-MM

  const [agg] = await ScanDailyStat.aggregate<{ total: number }>([
    {
      $match: {
        ownerId,
        date: { $gte: `${monthPrefix}-01`, $lte: `${monthPrefix}-31` },
      },
    },
    { $group: { _id: null, total: { $sum: '$totalScans' } } },
  ]).exec();

  const currentScans = agg?.total ?? 0;
  return {
    allowed: currentScans < effectiveLimit,
    currentScans,
    limit: effectiveLimit,
  };
}
