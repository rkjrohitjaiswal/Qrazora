import { Suspense } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { AdminUsersClient } from '@/components/admin/AdminUsersClient';
import { requireAdminPage } from '@/lib/admin-page-guard';

async function AdminUsersContent() {
  const session = await requireAdminPage();
  return (
    <AdminShell username={session.username}>
      <AdminUsersClient />
    </AdminShell>
  );
}

export default function AdminUsersPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] text-sm text-[#66758A]">
          Loading Users...
        </div>
      }
    >
      <AdminUsersContent />
    </Suspense>
  );
}
