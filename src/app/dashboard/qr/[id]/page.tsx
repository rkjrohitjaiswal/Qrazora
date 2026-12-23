import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { DashboardShell } from '@/components/DashboardShell';
import { QrAnalyticsDetail } from '@/components/QrAnalyticsDetail';
import { getAppSession } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db';
import { getPlanQuota } from '@/lib/entitlements';
import { getQrOverviewStats } from '@/lib/qr-service';

async function QrDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getAppSession();
  if (!session) {
    redirect('/login');
  }
  if (session.role !== 'admin' && !session.emailVerified) {
    redirect('/dashboard');
  }

  const { id } = await params;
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
      <QrAnalyticsDetail qrId={id} allowCsvExport={quota.allowCsvExport} />
    </DashboardShell>
  );
}

export default function QrAnalyticsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] text-sm text-[#17243A]/60">
          Loading QR Analytics...
        </div>
      }
    >
      <QrDetailContent params={params} />
    </Suspense>
  );
}
