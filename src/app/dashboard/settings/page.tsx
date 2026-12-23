import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { DashboardShell } from '@/components/DashboardShell';
import { AccountSettings } from '@/components/AccountSettings';
import { MaintenanceScreen } from '@/components/MaintenanceScreen';
import { getAppSession } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db';
import { getPlanQuota } from '@/lib/entitlements';
import { getPlatformSettingsSafe } from '@/lib/platform-settings';
import { getQrOverviewStats } from '@/lib/qr-service';

async function SettingsContent() {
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

  const quota = getPlanQuota(session.planId);
  let qrCount = 0;

  try {
    await connectToDatabase();
    const stats = await getQrOverviewStats(session.ownerId);
    qrCount = stats.totalCount;
  } catch {
    qrCount = 0;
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
      <AccountSettings
        initialName={session.username}
        email={session.email ?? ''}
        role={session.role}
        planLabel={quota.label}
        emailVerified={session.role === 'admin' || Boolean(session.emailVerified)}
        isEnvAdmin={session.userId === 'admin'}
      />
    </DashboardShell>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] text-sm text-[#17243A]/60">
          Loading Account Settings...
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
