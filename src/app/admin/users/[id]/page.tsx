import { Suspense } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { AdminUserDetailClient } from '@/components/admin/AdminUserDetailClient';
import { requireAdminPage } from '@/lib/admin-page-guard';

async function AdminUserDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAdminPage();
  const { id } = await params;
  return (
    <AdminShell username={session.username}>
      <AdminUserDetailClient userId={id} />
    </AdminShell>
  );
}

export default function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] text-sm text-[#66758A]">
          Loading User Details...
        </div>
      }
    >
      <AdminUserDetailContent params={params} />
    </Suspense>
  );
}
