import { Suspense } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { requireAdminPage } from '@/lib/admin-page-guard';
import {
  getPlatformAdminAnalytics,
  parseAnalyticsDateRange,
} from '@/lib/analytics-service';
import { connectToDatabase } from '@/lib/db';

async function AdminAnalyticsContent() {
  const session = await requireAdminPage();
  await connectToDatabase();
  const range = parseAnalyticsDateRange({ range: '30d', maxRetentionDays: 365 });
  const data = await getPlatformAdminAnalytics(range);

  return (
    <AdminShell username={session.username}>
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="font-heading mb-2 text-3xl font-bold text-[#17243A]">
          Platform Analytics
        </h1>
        <p className="mb-8 text-sm text-[#66758A]">
          30-day aggregate scan intelligence across all accounts.
        </p>

        <div className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="saas-card rounded-2xl p-5">
            <div className="text-xs font-semibold uppercase text-[#66758A]">
              Total Users
            </div>
            <div className="mt-1 font-heading text-2xl font-bold text-[#17243A]">
              {data.totalUsers}
            </div>
          </div>
          <div className="saas-card rounded-2xl p-5">
            <div className="text-xs font-semibold uppercase text-[#66758A]">
              Active QRs
            </div>
            <div className="mt-1 font-heading text-2xl font-bold text-[#2457D6]">
              {data.activeQrs}
            </div>
          </div>
          <div className="saas-card rounded-2xl p-5">
            <div className="text-xs font-semibold uppercase text-[#66758A]">
              30d Scans
            </div>
            <div className="mt-1 font-heading text-2xl font-bold text-[#13A895]">
              {data.totalScans}
            </div>
          </div>
          <div className="saas-card rounded-2xl p-5">
            <div className="text-xs font-semibold uppercase text-[#66758A]">
              Unique Visitors
            </div>
            <div className="mt-1 font-heading text-2xl font-bold text-[#17243A]">
              {data.uniqueVisitors}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="saas-card rounded-2xl p-6">
            <h2 className="font-heading mb-4 text-base font-semibold text-[#17243A]">
              Top Countries
            </h2>
            <div className="space-y-2 text-xs">
              {data.locations.countries.map((c) => (
                <div
                  key={c.name}
                  className="flex justify-between rounded-lg bg-[#F7F8FC] px-3 py-2"
                >
                  <span className="font-medium text-[#17243A]">{c.name}</span>
                  <span className="font-mono font-semibold text-[#2457D6]">{c.count}</span>
                </div>
              ))}
              {data.locations.countries.length === 0 && (
                <p className="text-[#66758A]">No location data yet.</p>
              )}
            </div>
          </section>

          <section className="saas-card rounded-2xl p-6">
            <h2 className="font-heading mb-4 text-base font-semibold text-[#17243A]">
              Top Devices
            </h2>
            <div className="space-y-2 text-xs">
              {data.devices.deviceTypes.map((d) => (
                <div
                  key={d.name}
                  className="flex justify-between rounded-lg bg-[#F7F8FC] px-3 py-2"
                >
                  <span className="capitalize font-medium text-[#17243A]">{d.name}</span>
                  <span className="font-mono font-semibold text-[#13A895]">{d.count}</span>
                </div>
              ))}
              {data.devices.deviceTypes.length === 0 && (
                <p className="text-[#66758A]">No device data yet.</p>
              )}
            </div>
          </section>
        </div>
      </div>
    </AdminShell>
  );
}

export default function AdminAnalyticsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] text-sm text-[#66758A]">
          Loading Platform Analytics...
        </div>
      }
    >
      <AdminAnalyticsContent />
    </Suspense>
  );
}
