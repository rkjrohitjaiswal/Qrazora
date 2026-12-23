import { Suspense } from 'react';
import { Navbar } from '@/components/Navbar';
import { QrStudio } from '@/components/QrStudio';
import { AnnouncementBanner } from '@/components/AnnouncementBanner';
import { DeveloperCredit } from '@/components/DeveloperCredit';
import { MaintenanceScreen } from '@/components/MaintenanceScreen';
import { StudioThemeBoundary } from '@/components/ui/SaasPrimitives';
import { getAppSession } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db';
import { getPlanQuota } from '@/lib/entitlements';
import { getCanonicalAppUrl } from '@/lib/env';
import { getPlatformSettingsSafe } from '@/lib/platform-settings';
import { getQrCodeById, type QrCodeDTO } from '@/lib/qr-service';

async function HomeContent({
  searchParams,
}: {
  searchParams: Promise<{ qr?: string }>;
}) {
  const [session, settings] = await Promise.all([
    getAppSession(),
    getPlatformSettingsSafe(),
  ]);
  if (settings.maintenanceMode && session?.role !== 'admin') {
    return <MaintenanceScreen banner={settings.announcementBanner} />;
  }
  const canonicalBaseUrl = getCanonicalAppUrl();
  const { qr } = await searchParams;

  const canSaveDynamicQr = Boolean(
    session && (session.role === 'admin' || session.emailVerified)
  );
  const allowAdvancedControls = Boolean(
    session && getPlanQuota(session.planId).allowAdvancedControls
  );

  let initialQr: QrCodeDTO | null = null;
  if (session && canSaveDynamicQr && qr) {
    try {
      await connectToDatabase();
      initialQr = await getQrCodeById(qr, session.ownerId);
    } catch {
      initialQr = null;
    }
  }

  return (
    <>
      <AnnouncementBanner message={settings.announcementBanner} />
      <Navbar isAuthenticated={Boolean(session)} role={session?.role} theme="studio" />
      <main className="flex-1">
        <QrStudio
          isAuthenticated={Boolean(session)}
          canSaveDynamicQr={canSaveDynamicQr}
          allowAdvancedControls={allowAdvancedControls}
          canonicalBaseUrl={canonicalBaseUrl}
          initialQr={initialQr}
        />
      </main>
      <footer className="no-print border-t border-[#303B4D]/80 bg-[#10141D] px-4 py-5 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[1440px]">
          <DeveloperCredit theme="dark" />
        </div>
      </footer>
    </>
  );
}

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ qr?: string }>;
}) {
  return (
    <StudioThemeBoundary className="min-h-screen flex flex-col bg-[#10141D] text-[#F4F7FC]">
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center text-sm text-[#A7B3C5]">
            Loading Qrazora QR Studio...
          </div>
        }
      >
        <HomeContent searchParams={searchParams} />
      </Suspense>
    </StudioThemeBoundary>
  );
}
