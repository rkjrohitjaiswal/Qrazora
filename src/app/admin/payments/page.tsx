import { Suspense } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { requireAdminPage } from '@/lib/admin-page-guard';
import { listAdminPayments } from '@/lib/admin-service';
import { connectToDatabase } from '@/lib/db';

async function AdminPaymentsContent() {
  const session = await requireAdminPage();
  await connectToDatabase();
  const data = await listAdminPayments({ page: 1, limit: 30 });

  return (
    <AdminShell username={session.username}>
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="font-heading mb-6 text-3xl font-bold text-[#17243A]">
          Payments & Invoices
        </h1>
        <section className="saas-card rounded-2xl p-6">
          {data.items.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#66758A]">
              No payment transactions recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E8EDF5] text-[#66758A]">
                  <tr>
                    <th className="py-2 pr-4 font-semibold">Invoice</th>
                    <th className="py-2 pr-4 font-semibold">Owner ID</th>
                    <th className="py-2 pr-4 font-semibold">Provider</th>
                    <th className="py-2 pr-4 font-semibold">Plan</th>
                    <th className="py-2 pr-4 font-semibold">Amount</th>
                    <th className="py-2 pr-4 font-semibold">Status</th>
                    <th className="py-2 font-semibold">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EDF5]">
                  {data.items.map((t) => (
                    <tr key={t.id} className="hover:bg-[#F7F8FC]">
                      <td className="py-3 pr-4 font-mono font-semibold text-[#2457D6]">
                        {t.invoiceNumber || '—'}
                      </td>
                      <td className="py-3 pr-4 font-mono text-[#66758A]">{t.ownerId}</td>
                      <td className="py-3 pr-4 capitalize text-[#17243A]">{t.provider}</td>
                      <td className="py-3 pr-4 uppercase font-medium text-[#17243A]">
                        {t.planId}
                      </td>
                      <td className="py-3 pr-4 font-mono font-semibold text-[#17243A]">
                        {t.currency} {(t.amountMinor / 100).toFixed(2)}
                      </td>
                      <td className="py-3 pr-4 capitalize text-[#13A895] font-medium">
                        {t.status}
                      </td>
                      <td className="py-3 text-[#66758A]">
                        {new Date(t.createdAt).toLocaleDateString()}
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

export default function AdminPaymentsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] text-sm text-[#66758A]">
          Loading Payments...
        </div>
      }
    >
      <AdminPaymentsContent />
    </Suspense>
  );
}
