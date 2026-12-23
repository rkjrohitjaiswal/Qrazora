import { Suspense } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowUpRight,
  QrCode,
  TrendingUp,
  Users,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { requireAdminPage } from '@/lib/admin-page-guard';
import { getAdminDashboardOverview } from '@/lib/admin-service';
import { connectToDatabase } from '@/lib/db';

async function AdminOverviewContent() {
  const session = await requireAdminPage();
  await connectToDatabase();
  const data = await getAdminDashboardOverview();

  const fmtUsd = `$${(data.mrrEstimate.usdMinor / 100).toLocaleString('en-US')}`;
  const fmtInr = `₹${(data.mrrEstimate.inrMinor / 100).toLocaleString('en-IN')}`;

  const totalPlanAccounts =
    data.subscriptionsByPlan.free +
    data.subscriptionsByPlan.starter +
    data.subscriptionsByPlan.pro +
    data.subscriptionsByPlan.business;

  return (
    <AdminShell username={session.username}>
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-[#E8EDF5] bg-[#FFFFFF] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#13A895]">
              Platform Operations
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#17243A] sm:text-3xl">
              Platform Control Center
            </h1>
            <p className="mt-1 text-sm text-[#17243A]/65">
              Live database metrics across users, dynamic QRs, scans, and billing.
            </p>
          </div>
          <Link
            href="/admin/qrs"
            className="saas-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold"
          >
            <span>Manage All QRs</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* Primary KPI Grid */}
        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="saas-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#17243A]/60">
                Registered Users
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2457D6]/10 text-[#2457D6]">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-3xl font-bold text-[#17243A]">
              {data.users.total.toLocaleString()}
            </div>
            <div className="mt-1.5 text-xs text-[#17243A]/60">
              {data.users.verified} verified • {data.users.suspended} suspended
            </div>
          </div>

          <div className="saas-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#17243A]/60">
                Dynamic QRs
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2457D6]/10 text-[#2457D6]">
                <QrCode className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-3xl font-bold text-[#2457D6]">
              {data.qrs.total.toLocaleString()}
            </div>
            <div className="mt-1.5 text-xs text-[#17243A]/60">
              {data.qrs.active} active • {data.qrs.paused} paused
            </div>
          </div>

          <div className="saas-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#17243A]/60">
                Scan Volume
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#13A895]/10 text-[#13A895]">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-3xl font-bold text-[#13A895]">
              {data.qrs.totalScans.toLocaleString()}
            </div>
            <div className="mt-1.5 text-xs text-[#17243A]/60">
              {data.qrs.monthlyScans.toLocaleString()} this month
            </div>
          </div>

          <div className="saas-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#17243A]/60">
                MRR Estimate
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E6F7EF] text-[#13A895]">
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-xl font-bold text-[#17243A]">
              {fmtInr} <span className="text-[#17243A]/40">/</span> {fmtUsd}
            </div>
            <div className="mt-2 text-xs text-[#17243A]/60">
              {data.payments.succeeded} paid • {data.payments.failed} failed •{' '}
              {data.payments.refunded} refunded
            </div>
          </div>
        </div>

        {/* Plan Distribution */}
        <section className="saas-card mb-8 rounded-2xl p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#17243A]">
                Accounts by Plan Tier
              </h2>
              <p className="text-xs text-[#17243A]/60">
                Active distribution across Free, Starter, Pro, and Business plans.
              </p>
            </div>
            <span className="rounded-full border border-[#E8EDF5] bg-[#F7F8FC] px-3 py-1 text-xs font-medium text-[#17243A]/70">
              {totalPlanAccounts.toLocaleString()} total accounts
            </span>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {(['free', 'starter', 'pro', 'business'] as const).map((tier) => {
              const count = data.subscriptionsByPlan[tier];
              const pct =
                totalPlanAccounts > 0
                  ? Math.round((count / totalPlanAccounts) * 100)
                  : 0;
              return (
                <div
                  key={tier}
                  className="rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#2457D6]">
                      {tier}
                    </span>
                    <span className="text-[11px] font-medium text-[#17243A]/55">
                      {pct}%
                    </span>
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-[#17243A]">
                    {count.toLocaleString()}
                  </div>
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E8EDF5]">
                    <div
                      className="h-full rounded-full bg-[#2457D6]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Recent Activity Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="saas-card rounded-2xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#17243A]">Recent Users</h2>
              <Link
                href="/admin/users"
                className="text-xs font-semibold text-[#2457D6] hover:underline"
              >
                View all
              </Link>
            </div>
            <div className="space-y-2.5 text-xs">
              {data.recentUsers.map((u) => (
                <Link
                  key={u.id}
                  href={`/admin/users/${u.id}`}
                  className="block rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-3 transition-colors hover:border-[#2457D6]/40 hover:bg-[#FFFFFF]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#17243A]">{u.name}</span>
                    <span className="rounded-full bg-[#FFFFFF] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#2457D6] border border-[#E8EDF5]">
                      {u.planId}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[#17243A]/60">{u.email}</div>
                  <div className="mt-1.5 text-[11px] font-medium uppercase text-[#13A895]">
                    {u.status}
                  </div>
                </Link>
              ))}
              {data.recentUsers.length === 0 && (
                <p className="rounded-xl border border-dashed border-[#E8EDF5] p-4 text-center text-[#17243A]/55">
                  No registered users yet.
                </p>
              )}
            </div>
          </section>

          <section className="saas-card rounded-2xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#17243A]">Recent Payments</h2>
              <Link
                href="/admin/payments"
                className="text-xs font-semibold text-[#2457D6] hover:underline"
              >
                View all
              </Link>
            </div>
            <div className="space-y-2.5 text-xs">
              {data.recentPayments.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-3"
                >
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-semibold text-[#2457D6]">
                      {p.invoiceNumber || p.provider}
                    </span>
                    <span className="font-semibold text-[#17243A]">
                      {p.currency} {(p.amountMinor / 100).toFixed(2)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between uppercase text-[#17243A]/65">
                    <span>{p.planId}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        p.status === 'succeeded'
                          ? 'bg-[#E6F7EF] text-[#13A895]'
                          : 'bg-[#FFF3DF] text-[#17243A]'
                      }`}
                    >
                      {p.status}
                    </span>
                  </div>
                </div>
              ))}
              {data.recentPayments.length === 0 && (
                <p className="rounded-xl border border-dashed border-[#E8EDF5] p-4 text-center text-[#17243A]/55">
                  No payment activity yet.
                </p>
              )}
            </div>
          </section>

          <section className="saas-card rounded-2xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#17243A]">
                Recent Audit Events
              </h2>
              <Link
                href="/admin/audit-logs"
                className="text-xs font-semibold text-[#2457D6] hover:underline"
              >
                View all
              </Link>
            </div>
            <div className="space-y-2.5 text-xs">
              {data.recentAuditLogs.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-3"
                >
                  <div className="font-mono font-semibold text-[#2457D6]">
                    {a.action}
                  </div>
                  <div className="mt-1 truncate text-[#17243A]/60">
                    {a.actorRole} • {a.targetType}:{a.targetId}
                  </div>
                </div>
              ))}
              {data.recentAuditLogs.length === 0 && (
                <p className="rounded-xl border border-dashed border-[#E8EDF5] p-4 text-center text-[#17243A]/55">
                  No audit events yet.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </AdminShell>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] text-sm text-[#17243A]/60">
          Loading Qrazora Control Center...
        </div>
      }
    >
      <AdminOverviewContent />
    </Suspense>
  );
}
