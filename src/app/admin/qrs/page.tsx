import { Suspense } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { AdminQrsClient } from '@/components/admin/AdminQrsClient';
import { requireAdminPage } from '@/lib/admin-page-guard';

async function AdminQrsContent() {
  const session = await requireAdminPage();
  return (
    <AdminShell username={session.username}>
      <AdminQrsClient />
    </AdminShell>
  );
}

export default function AdminQrsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] text-sm text-[#66758A]">
          Loading QR Moderation...
        </div>
      }
    >
      <AdminQrsContent />
    </Suspense>
  );
}
