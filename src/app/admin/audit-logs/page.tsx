import { Suspense } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { requireAdminPage } from '@/lib/admin-page-guard';
import { listAdminAuditLogs } from '@/lib/admin-service';
import { connectToDatabase } from '@/lib/db';

async function AdminAuditLogsContent() {
  const session = await requireAdminPage();
  await connectToDatabase();
  const data = await listAdminAuditLogs({ page: 1, limit: 40 });

  return (
    <AdminShell username={session.username}>
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="font-heading mb-6 text-3xl font-bold text-[#17243A]">
          Security Audit Logs
        </h1>
        <section className="saas-card rounded-2xl p-6">
          {data.items.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#66758A]">
              No audit events recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E8EDF5] text-[#66758A]">
                  <tr>
                    <th className="py-2 pr-4 font-semibold">Timestamp</th>
                    <th className="py-2 pr-4 font-semibold">Action</th>
                    <th className="py-2 pr-4 font-semibold">Actor</th>
                    <th className="py-2 pr-4 font-semibold">Target</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EDF5]">
                  {data.items.map((a) => (
                    <tr key={a.id} className="hover:bg-[#F7F8FC]">
                      <td className="py-2.5 pr-4 font-mono text-[#66758A]">
                        {new Date(a.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-[#2457D6]">
                        {a.action}
                      </td>
                      <td className="py-2.5 pr-4 text-[#17243A]">
                        {a.actorRole} ({a.actorId})
                      </td>
                      <td className="py-2.5 text-[#66758A]">
                        {a.targetType}:{a.targetId}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AdminShell>
  );
}

export default function AdminAuditLogsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] text-sm text-[#66758A]">
          Loading Audit Logs...
        </div>
      }
    >
      <AdminAuditLogsContent />
    </Suspense>
  );
}
