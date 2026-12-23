import { Suspense } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { AdminSettingsClient } from '@/components/admin/AdminSettingsClient';
import { requireAdminPage } from '@/lib/admin-page-guard';

async function AdminSettingsContent() {
  const session = await requireAdminPage();
  return (
    <AdminShell username={session.username}>
      <AdminSettingsClient
        isEnvAdmin={session.userId === 'admin'}
        adminEmail={session.email ?? ''}
      />
    </AdminShell>
  );
}

export default function AdminSettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] text-sm text-[#66758A]">
          Loading Platform Settings...
        </div>
      }
    >
      <AdminSettingsContent />
    </Suspense>
  );
}
