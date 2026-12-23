'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RefreshCw, Search } from 'lucide-react';
import { SaasBadge, SaasCard } from '@/components/ui/SaasPrimitives';

interface AdminQrRow {
  id: string;
  shortCode: string;
  title: string;
  destinationUrl: string;
  status: 'active' | 'paused';
  qrType: string;
  ownerId: string;
  scanCount: number;
}

export function AdminQrsClient() {
  const [items, setItems] = useState<AdminQrRow[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [qrType, setQrType] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (targetPage: number) => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({
        page: String(targetPage),
        limit: '20',
        status,
        qrType,
      });
      if (q.trim()) sp.set('q', q.trim());
      const res = await fetch(`/api/admin/qrs?${sp.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) {
        setItems(data.items ?? []);
        setPage(data.pagination?.page ?? 1);
        setTotalPages(data.pagination?.totalPages ?? 1);
      }
    } finally {
      setLoading(false);
    }
  }, [q, status, qrType]);

  useEffect(() => {
    const t = setTimeout(() => load(1), 200);
    return () => clearTimeout(t);
  }, [load]);

  async function toggleStatus(item: AdminQrRow) {
    const nextStatus = item.status === 'active' ? 'paused' : 'active';
    const res = await fetch(`/api/admin/qrs/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      await load(page);
    }
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="font-heading mb-6 text-3xl font-bold text-[#17243A]">
        Global QR Moderation
      </h1>

      <div className="mb-6 flex flex-wrap gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#66758A]" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by title or shortCode..."
            className="saas-input w-full py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="saas-input px-3 py-2 text-sm"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
        </select>
        <select
          value={qrType}
          onChange={(e) => setQrType(e.target.value)}
          className="saas-input px-3 py-2 text-sm"
        >
          <option value="all">All Types</option>
          <option value="url">URL</option>
          <option value="vcard">vCard</option>
          <option value="wifi">Wi-Fi</option>
          <option value="multilink">Multi-Link</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="upi">UPI</option>
        </select>
      </div>

      <SaasCard>
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-[#66758A]">
            <RefreshCw className="h-4 w-4 animate-spin text-[#2457D6]" />
            <span>Loading QR codes...</span>
          </div>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#66758A]">No QR codes found.</p>
        ) : (
          <div className="space-y-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#17243A]">{item.title}</span>
                    <code className="rounded bg-[#FFFFFF] px-2 py-0.5 font-mono text-xs font-medium text-[#2457D6]">
                      /r/{item.shortCode}
                    </code>
                    <SaasBadge tone="neutral" className="uppercase">
                      {item.qrType}
                    </SaasBadge>
                    <span className="text-xs text-[#66758A]">
                      owner: {item.ownerId} • {item.scanCount} scans
                    </span>
                  </div>
                  <div className="mt-1 truncate font-mono text-xs text-[#66758A]">
                    {item.destinationUrl || '(typed payload)'}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => toggleStatus(item)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                    item.status === 'paused'
                      ? 'border-[#13A895]/30 bg-[#E6F7EF] text-[#0D7A4B]'
                      : 'border-amber-300/50 bg-[#FFF3DF] text-[#9A5B13]'
                  }`}
                >
                  {item.status === 'paused' ? (
                    <>
                      <Play className="h-3.5 w-3.5" /> Resume
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5" /> Pause
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-[#E8EDF5] pt-4 text-xs text-[#66758A]">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => load(page - 1)}
                className="saas-btn-secondary inline-flex items-center gap-1 px-3 py-1 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => load(page + 1)}
                className="saas-btn-secondary inline-flex items-center gap-1 px-3 py-1 disabled:opacity-40"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </SaasCard>
    </div>
  );
}
