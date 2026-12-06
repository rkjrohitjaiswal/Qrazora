import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { AdminDashboard } from '@/components/AdminDashboard';
import { getAdminSession } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db';
import { getCanonicalAppUrl } from '@/lib/env';
import { listQrCodes, type QrCodeDTO } from '@/lib/qr-service';

async function AdminContent() {
  const session = await getAdminSession();
  if (!session) {
    redirect('/admin/login');
  }

  let items: QrCodeDTO[] = [];
  let dbError: string | null = null;

  try {
    await connectToDatabase();
    items = await listQrCodes(session.ownerId);
  } catch {
    dbError =
      'Database connection is currently unavailable. Check MONGODB_URI in .env.local.';
  }

  return (
    <>
      <Navbar isAuthenticated={true} />
      <main className="flex-1">
        <AdminDashboard
          initialItems={items}
          username={session.username}
          canonicalBaseUrl={getCanonicalAppUrl()}
          dbError={dbError}
        />
      </main>
    </>
  );
}

export default function AdminPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#090A0C]">
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center text-sm text-[#F3F0ED]/60">
            Loading Qrazora Admin Console...
          </div>
        }
      >
        <AdminContent />
      </Suspense>
    </div>
  );
}
