import { Suspense } from 'react';
import { Navbar } from '@/components/Navbar';
import { QrStudio } from '@/components/QrStudio';
import { getAdminSession } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db';
import { getCanonicalAppUrl } from '@/lib/env';
import { getQrCodeById, type QrCodeDTO } from '@/lib/qr-service';

async function HomeContent({
  searchParams,
}: {
  searchParams: Promise<{ qr?: string }>;
}) {
  const session = await getAdminSession();
  const canonicalBaseUrl = getCanonicalAppUrl();
  const { qr } = await searchParams;

  let initialQr: QrCodeDTO | null = null;
  if (session && qr) {
    try {
      await connectToDatabase();
      initialQr = await getQrCodeById(qr, session.ownerId);
    } catch {
      initialQr = null;
    }
  }

  return (
    <>
      <Navbar isAuthenticated={Boolean(session)} />
      <main className="flex-1">
        <QrStudio
          isAuthenticated={Boolean(session)}
          canonicalBaseUrl={canonicalBaseUrl}
          initialQr={initialQr}
        />
      </main>
    </>
  );
}

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ qr?: string }>;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-[#090A0C]">
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center text-sm text-[#F3F0ED]/60">
            Loading Qrazora QR Studio...
          </div>
        }
      >
        <HomeContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
