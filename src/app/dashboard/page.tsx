import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { DashboardShell } from '@/components/DashboardShell';
import { UserDashboard } from '@/components/UserDashboard';
import { AnnouncementBanner } from '@/components/AnnouncementBanner';
import { MaintenanceScreen } from '@/components/MaintenanceScreen';
import {
  getAnalyticsOverview,
  getAnalyticsTimeline,
  parseAnalyticsDateRange,
} from '@/lib/analytics-service';
import { getAppSession } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db';
import { checkMonthlyScanQuota, getPlanQuota } from '@/lib/entitlements';
import { getCanonicalAppUrl } from '@/lib/env';
import { listFolders, type FolderDTO } from '@/lib/folder-service';
import { getPlatformSettingsSafe } from '@/lib/platform-settings';
import {
  queryQrCodes,
  type QrCodeDTO,
  type QrDashboardStats,
} from '@/lib/qr-service';

async function DashboardContent() {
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
  const maxQrCodes =
    session.planId === 'free' ? settings.freePlanMaxQrs : quota.maxQrCodes;
  const maxMonthlyScans =
    session.planId === 'free'
      ? settings.freePlanMaxMonthlyScans
      : quota.maxMonthlyScans;

  let items: QrCodeDTO[] = [];
  let folders: FolderDTO[] = [];
  let stats: QrDashboardStats = {
    totalCount: 0,
    activeCount: 0,
    pausedCount: 0,
    totalScans: 0,
  };
  let totalPages = 1;
  let totalFiltered = 0;
  let uniqueScanners = 0;
  let monthlyScans = 0;
  let timeline: { date: string; totalScans: number; uniqueVisitors: number }[] = [];
  let dbError: string | null = null;

  if (canManageQr) {
    try {
      await connectToDatabase();
      const range14 = parseAnalyticsDateRange({
        range: 'custom',
        from: new Date(Date.now() - 13 * 86_400_000).toISOString().slice(0, 10),
        maxRetentionDays: quota.analyticsRetentionDays,
      });
      const range30 = parseAnalyticsDateRange({
        range: '30d',
        maxRetentionDays: quota.analyticsRetentionDays,
      });

      const [qrPage, folderList, overview, tl, scanQuota] = await Promise.all([
        queryQrCodes(session.ownerId, { page: 1, limit: 12 }),
        listFolders(session.ownerId),
        getAnalyticsOverview(session.ownerId, range30),
        getAnalyticsTimeline(session.ownerId, range14),
        checkMonthlyScanQuota(
          session.ownerId,
          session.planId,
          settings.freePlanMaxMonthlyScans
        ),
      ]);
      items = qrPage.items;
      stats = qrPage.stats;
      totalPages = qrPage.totalPages;
      totalFiltered = qrPage.totalFiltered;
      folders = folderList;
      uniqueScanners = overview.uniqueVisitors;
      timeline = tl;
      monthlyScans = scanQuota.currentScans;
    } catch {
      dbError = 'Database connection is currently unavailable.';
    }
  }

  return (
    <DashboardShell
      name={session.username}
      email={session.email ?? ''}
      role={session.role}
      planLabel={quota.label}
      qrCount={stats.totalCount}
      maxQrCodes={maxQrCodes}
    >
      <AnnouncementBanner message={settings.announcementBanner} />
      <UserDashboard
        initialItems={items}
        initialFolders={folders}
        initialStats={stats}
        initialTotalPages={totalPages}
        initialTotalFiltered={totalFiltered}
        uniqueScanners={uniqueScanners}
        monthlyScans={monthlyScans}
        maxMonthlyScans={maxMonthlyScans}
        timeline={timeline}
        name={session.username}
        email={session.email ?? ''}
        planLabel={quota.label}
        maxQrCodes={maxQrCodes}
        canManageQr={canManageQr}
        canonicalBaseUrl={getCanonicalAppUrl()}
        dbError={dbError}
      />
    </DashboardShell>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] text-sm text-[#17243A]/60">
          Loading Qrazora Workspace...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
