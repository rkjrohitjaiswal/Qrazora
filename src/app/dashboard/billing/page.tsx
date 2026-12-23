import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { DashboardShell } from '@/components/DashboardShell';
import { BillingDashboard } from '@/components/BillingDashboard';
import { MaintenanceScreen } from '@/components/MaintenanceScreen';
import { getAppSession } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db';
import { getPlanQuota, listAllPlans } from '@/lib/entitlements';
import { getPlatformSettingsSafe } from '@/lib/platform-settings';
import { getQrOverviewStats } from '@/lib/qr-service';

async function BillingContent() {
  const [session, settings] = await Promise.all([
    getAppSession(),
    getPlatformSettingsSafe(),
  ]);
  if (!session) {
    redirect('/login');
  }
  if (settings.maintenanceMode && session.role !== 'admin') {
    return <MaintenanceScreen banner={settings.announcementBanner} />;
  }

  const canManageQr = session.role === 'admin' || Boolean(session.emailVerified);
  const quota = getPlanQuota(session.planId);
  let qrCount = 0;

  if (canManageQr) {
    try {
      await connectToDatabase();
      const stats = await getQrOverviewStats(session.ownerId);
      qrCount = stats.totalCount;
    } catch {
      qrCount = 0;
    }
  }

  return (
    <DashboardShell
      name={session.username}
      email={session.email ?? ''}
      role={session.role}
      planLabel={quota.label}
      qrCount={qrCount}
      maxQrCodes={quota.maxQrCodes}
    >
      <BillingDashboard
        plans={listAllPlans()}
        canManageQr={canManageQr}
        isEnvAdmin={session.userId === 'admin'}
      />
    </DashboardShell>
  );
}

export default function BillingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] text-sm text-[#17243A]/60">
          Loading Billing...
        </div>
      }
    >
      <BillingContent />
    </Suspense>
  );
}
