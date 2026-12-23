'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
  Users,
} from 'lucide-react';

interface QrAnalyticsDetailProps {
  qrId: string;
  allowCsvExport: boolean;
}

interface DetailResponse {
  qr: {
    id: string;
    title: string;
    shortCode: string;
    qrType: string;
    qrMode: string;
    status: string;
    allTimeScans: number;
  };
  summary: {
    totalScans: number;
    uniqueVisitors: number;
  };
  history: {
    items: {
      scannedAt: string;
      country: string;
      city: string;
      deviceType: string;
      os: string;
      browser: string;
      referrerHost: string;
    }[];
    page: number;
    total: number;
    totalPages: number;
  };
}

export function QrAnalyticsDetail({ qrId, allowCsvExport }: QrAnalyticsDetailProps) {
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DetailResponse | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/analytics/qr/${qrId}?range=${range}&page=${page}&limit=15`,
        { cache: 'no-store' }
      );
      const body = await res.json();
      if (!res.ok) {
        setError(body.error || 'Could not load QR analytics.');
        return;
      }
      setData(body);
    } catch {
      setError('Network error loading QR analytics.');
    } finally {
      setLoading(false);
    }
  }, [qrId, range, page]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2457D6] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Dashboard</span>
        </Link>

        <div className="flex items-center gap-2">
          {(['7d', '30d', '90d'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setRange(r);
                setPage(1);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium ${
                range === r
                  ? 'bg-[#2457D6] text-white'
                  : 'border border-[#E8EDF5] bg-[#FFFFFF] text-[#17243A]/75'
              }`}
            >
              {r}
            </button>
          ))}
          {allowCsvExport && (
            <a
              href={`/api/analytics/export?range=${range}&qrId=${qrId}`}
              className="saas-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV</span>
            </a>
          )}
        </div>
      </div>

      {error ? (
        <div className="flex items-center gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4 text-red-600" />
          <span>{error}</span>
        </div>
      ) : loading || !data ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#17243A]/60">
          <RefreshCw className="h-4 w-4 animate-spin text-[#2457D6]" />
          <span>Loading QR analytics...</span>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="saas-card rounded-2xl p-6">
            <h1 className="text-2xl font-bold text-[#17243A]">{data.qr.title}</h1>
            <p className="mt-1 font-mono text-xs text-[#2457D6]">
              /r/{data.qr.shortCode} • {data.qr.qrType} • {data.qr.status}
            </p>
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-4">
                <div className="flex items-center justify-between text-xs text-[#17243A]/60">
                  <span>Range Scans</span>
                  <Activity className="h-4 w-4 text-[#2457D6]" />
                </div>
                <div className="mt-1 text-2xl font-bold text-[#17243A]">
                  {data.summary.totalScans}
                </div>
              </div>
              <div className="rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-4">
                <div className="flex items-center justify-between text-xs text-[#17243A]/60">
                  <span>Unique Visitors</span>
                  <Users className="h-4 w-4 text-[#13A895]" />
                </div>
                <div className="mt-1 text-2xl font-bold text-[#13A895]">
                  {data.summary.uniqueVisitors}
                </div>
              </div>
              <div className="rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-4">
                <div className="text-xs text-[#17243A]/60">All-Time Scans</div>
                <div className="mt-1 text-2xl font-bold text-[#2457D6]">
                  {data.qr.allTimeScans}
                </div>
              </div>
            </div>
          </div>

          <section className="saas-card rounded-2xl p-6">
            <h2 className="mb-4 text-base font-semibold text-[#17243A]">
              Recent Scan History ({data.history.total})
            </h2>
            {data.history.items.length === 0 ? (
              <p className="text-xs text-[#17243A]/55">No scans recorded in this range.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E8EDF5] text-[#17243A]/60">
                    <tr>
                      <th className="py-2 pr-4">Time (UTC)</th>
                      <th className="py-2 pr-4">Location</th>
                      <th className="py-2 pr-4">Device / OS</th>
                      <th className="py-2 pr-4">Browser</th>
                      <th className="py-2">Referrer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EDF5]">
                    {data.history.items.map((ev, i) => (
                      <tr key={i} className="text-[#17243A]/85">
                        <td className="py-2.5 pr-4 font-mono">
                          {new Date(ev.scannedAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4">
                          {ev.city}, {ev.country}
                        </td>
                        <td className="py-2.5 pr-4">
                          {ev.deviceType} • {ev.os}
                        </td>
                        <td className="py-2.5 pr-4">{ev.browser}</td>
                        <td className="py-2.5">{ev.referrerHost}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {data.history.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between border-t border-[#E8EDF5] pt-4 text-xs text-[#17243A]/65">
                <span>
                  Page {data.history.page} of {data.history.totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="saas-btn-secondary inline-flex items-center gap-1 rounded-lg px-3 py-1 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={page >= data.history.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="saas-btn-secondary inline-flex items-center gap-1 rounded-lg px-3 py-1 disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
