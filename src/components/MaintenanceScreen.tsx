import Link from 'next/link';
import { QrCode, Wrench } from 'lucide-react';

export function MaintenanceScreen({ banner }: { banner?: string }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F7F8FC] px-4 text-[#17243A]">
      <div className="mb-8 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2457D6] text-white shadow-sm">
          <QrCode className="h-5 w-5 stroke-[2.2]" />
        </div>
        <span className="font-heading text-xl font-bold tracking-tight text-[#17243A]">
          QRAZORA
        </span>
      </div>

      <div className="saas-card w-full max-w-md rounded-2xl p-8 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-[#E8EDF5] bg-[#FFF3DF] text-[#B45309]">
          <Wrench className="h-6 w-6" />
        </div>
        <h1 className="font-heading text-xl font-semibold text-[#17243A]">
          Scheduled Maintenance
        </h1>
        <p className="mt-2 text-sm text-[#66758A]">
          {banner?.trim() ||
            'Qrazora is undergoing brief scheduled maintenance. Existing dynamic QR redirects remain active.'}
        </p>
        <div className="mt-6">
          <Link
            href="/admin/login"
            className="text-xs font-semibold text-[#2457D6] hover:underline"
          >
            Administrator Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
