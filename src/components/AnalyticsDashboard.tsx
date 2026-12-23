'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Download,
  Globe,
  MonitorSmartphone,
  Share2,
  Users,
} from 'lucide-react';

interface TimelinePoint {
  date: string;
  totalScans: number;
  uniqueVisitors: number;
}

interface BreakdownItem {
  name: string;
  count: number;
}

interface CityItem {
  country: string;
  city: string;
  count: number;
}

interface TopQrItem {
  id: string;
  title: string;
  shortCode: string;
  qrType: string;
  scans: number;
}

interface AnalyticsDashboardProps {
  canManageQr: boolean;
  allowCsvExport: boolean;
  retentionDays: number;
}

export function AnalyticsDashboard({
  canManageQr,
  allowCsvExport,
  retentionDays,
}: AnalyticsDashboardProps) {
  const [range, setRange] = useState<'7d' | '30d' | '90d' | 'custom'>('30d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [totalScans, setTotalScans] = useState(0);
  const [uniqueVisitors, setUniqueVisitors] = useState(0);
  const [activeQrs, setActiveQrs] = useState(0);
  const [topQrs, setTopQrs] = useState<TopQrItem[]>([]);
  const [timeline, setTimeline] = useState<TimelinePoint[]>([]);
  const [deviceTypes, setDeviceTypes] = useState<BreakdownItem[]>([]);
  const [browsers, setBrowsers] = useState<BreakdownItem[]>([]);
  const [countries, setCountries] = useState<BreakdownItem[]>([]);
  const [cities, setCities] = useState<CityItem[]>([]);
  const [referrers, setReferrers] = useState<BreakdownItem[]>([]);

  const buildQuery = useCallback(() => {
    const params = new URLSearchParams({ range });
    if (range === 'custom' && customFrom) {
      params.set('from', customFrom);
      if (customTo) params.set('to', customTo);
    }
    return params.toString();
  }, [range, customFrom, customTo]);

  const loadAll = useCallback(async () => {
    if (!canManageQr) {
      setLoading(false);
      return;
    }
    if (range === 'custom' && !customFrom) return;

    setLoading(true);
    setError(null);
    const qs = buildQuery();

    try {
      const [ovRes, tlRes, devRes, locRes, refRes] = await Promise.all([
        fetch(`/api/analytics/overview?${qs}`, { cache: 'no-store' }),
        fetch(`/api/analytics/timeline?${qs}`, { cache: 'no-store' }),
        fetch(`/api/analytics/devices?${qs}`, { cache: 'no-store' }),
        fetch(`/api/analytics/locations?${qs}`, { cache: 'no-store' }),
        fetch(`/api/analytics/referrers?${qs}`, { cache: 'no-store' }),
      ]);

      if (!ovRes.ok) {
        const body = await ovRes.json().catch(() => null);
        setError(body?.error || 'Unable to load analytics.');
        return;
      }

      const [ov, tl, dev, loc, ref] = await Promise.all([
        ovRes.json(),
        tlRes.json(),
        devRes.json(),
        locRes.json(),
        refRes.json(),
      ]);

      setTotalScans(ov.totalScans ?? 0);
      setUniqueVisitors(ov.uniqueVisitors ?? 0);
      setActiveQrs(ov.activeQrs ?? 0);
      setTopQrs(ov.topQrs ?? []);
      setTimeline(tl.timeline ?? []);
      setDeviceTypes(dev.deviceTypes ?? []);
      setBrowsers(dev.browsers ?? []);
      setCountries(loc.countries ?? []);
      setCities(loc.cities ?? []);
      setReferrers(ref.referrers ?? []);
    } catch {
      setError('Network error loading analytics.');
    } finally {
      setLoading(false);
    }
  }, [canManageQr, range, customFrom, buildQuery]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const maxTimelineScans = Math.max(1, ...timeline.map((t) => t.totalScans));

  function renderBarList(items: BreakdownItem[], emptyText: string) {
    if (items.length === 0) {
      return <p className="text-xs text-[#17243A]/55">{emptyText}</p>;
    }
    const maxVal = Math.max(1, ...items.map((i) => i.count));
    return (
      <div className="space-y-2.5">
        {items.map((item) => (
          <div key={item.name}>
            <div className="mb-1 flex justify-between text-xs">
              <span className="truncate font-medium text-[#17243A]/85">{item.name}</span>
              <span className="font-mono font-semibold text-[#2457D6]">{item.count}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F7F8FC]">
              <div
                className="h-full rounded-full bg-[#2457D6]"
                style={{ width: `${Math.round((item.count / maxVal) * 100)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#17243A] sm:text-3xl">
            Scan Analytics
          </h1>
          <p className="mt-1 text-sm text-[#17243A]/65">
            Privacy-safe scan intelligence (retention window: {retentionDays} days).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['7d', '30d', '90d', 'custom'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setRange(preset)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-medium ${
                range === preset
                  ? 'bg-[#2457D6] text-white'
                  : 'border border-[#E8EDF5] bg-[#FFFFFF] text-[#17243A]/75 hover:text-[#17243A]'
              }`}
            >
              {preset === 'custom' ? 'Custom' : `Last ${preset.replace('d', ' days')}`}
            </button>
          ))}

          {allowCsvExport ? (
            <a
              href={`/api/analytics/export?${buildQuery()}`}
              className="saas-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </a>
          ) : (
            <span className="rounded-xl border border-[#E8EDF5] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#17243A]/50">
              CSV Export (Starter+)
            </span>
          )}
        </div>
      </div>

      {range === 'custom' && (
        <div className="saas-card mb-6 flex flex-wrap items-center gap-3 rounded-2xl p-4">
          <input
            type="date"
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
            className="saas-input rounded-xl px-3 py-1.5 text-xs"
          />
          <span className="text-xs text-[#17243A]/60">to</span>
          <input
            type="date"
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
            className="saas-input rounded-xl px-3 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={loadAll}
            className="saas-btn-primary rounded-xl px-3.5 py-1.5 text-xs"
          >
            Apply Range
          </button>
        </div>
      )}

      {!canManageQr ? (
        <div className="saas-card rounded-2xl p-10 text-center">
          <p className="text-sm text-[#17243A]/75">
            Verify your email address in your workspace to unlock analytics.
          </p>
        </div>
      ) : error ? (
        <div className="mb-6 flex items-center gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4 text-red-600" />
          <span>{error}</span>
        </div>
      ) : loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-24 animate-pulse rounded-2xl border border-[#E8EDF5] bg-[#FFFFFF]"
              />
            ))}
          </div>
          <div className="h-52 animate-pulse rounded-2xl border border-[#E8EDF5] bg-[#FFFFFF]" />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="saas-card rounded-2xl p-5">
              <div className="flex items-center justify-between text-xs font-medium text-[#17243A]/60">
                <span>Total Scans</span>
                <Activity className="h-4 w-4 text-[#2457D6]" />
              </div>
              <div className="mt-2 text-3xl font-bold text-[#17243A]">{totalScans}</div>
            </div>
            <div className="saas-card rounded-2xl p-5">
              <div className="flex items-center justify-between text-xs font-medium text-[#17243A]/60">
                <span>Unique Visitors</span>
                <Users className="h-4 w-4 text-[#13A895]" />
              </div>
              <div className="mt-2 text-3xl font-bold text-[#13A895]">
                {uniqueVisitors}
              </div>
            </div>
            <div className="saas-card rounded-2xl p-5">
              <div className="flex items-center justify-between text-xs font-medium text-[#17243A]/60">
                <span>Active Dynamic QRs</span>
                <BarChart3 className="h-4 w-4 text-[#2457D6]" />
              </div>
              <div className="mt-2 text-3xl font-bold text-[#2457D6]">{activeQrs}</div>
            </div>
          </div>

          <section className="saas-card rounded-2xl p-6">
            <h2 className="mb-4 text-base font-semibold text-[#17243A]">
              Scan Timeline
            </h2>
            {timeline.length === 0 ? (
              <p className="text-xs text-[#17243A]/55">No scan data in this range.</p>
            ) : (
              <div className="flex h-44 items-end gap-1 overflow-x-auto pb-2">
                {timeline.map((pt) => {
                  const pct = Math.max(
                    4,
                    Math.round((pt.totalScans / maxTimelineScans) * 100)
                  );
                  return (
                    <div
                      key={pt.date}
                      title={`${pt.date}: ${pt.totalScans} scans (${pt.uniqueVisitors} unique)`}
                      className="group relative flex h-full min-w-[10px] flex-1 flex-col items-center justify-end"
                    >
                      <div
                        className="w-full rounded-t bg-[#2457D6]/80 transition-colors group-hover:bg-[#13A895]"
                        style={{ height: `${pt.totalScans === 0 ? 3 : pct}%` }}
                      />
                    </div>
                  );
                })}
              </div>
            )}
            {timeline.length > 0 && (
              <div className="mt-2 flex justify-between text-[11px] text-[#17243A]/50">
                <span>{timeline[0]?.date}</span>
                <span>{timeline[timeline.length - 1]?.date}</span>
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="saas-card rounded-2xl p-6">
              <div className="mb-4 flex items-center gap-2">
                <MonitorSmartphone className="h-4 w-4 text-[#2457D6]" />
                <h2 className="text-base font-semibold text-[#17243A]">
                  Devices & Browsers
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <div>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#17243A]/55">
                    Devices
                  </div>
                  {renderBarList(deviceTypes, 'No device data yet.')}
                </div>
                <div>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#17243A]/55">
                    Browsers
                  </div>
                  {renderBarList(browsers, 'No browser data yet.')}
                </div>
              </div>
            </section>

            <section className="saas-card rounded-2xl p-6">
              <div className="mb-4 flex items-center gap-2">
                <Globe className="h-4 w-4 text-[#13A895]" />
                <h2 className="text-base font-semibold text-[#17243A]">
                  Countries & Cities
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <div>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#17243A]/55">
                    Top Countries
                  </div>
                  {renderBarList(countries, 'No country data yet.')}
                </div>
                <div>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#17243A]/55">
                    Top Cities
                  </div>
                  {cities.length === 0 ? (
                    <p className="text-xs text-[#17243A]/55">No city data yet.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {cities.slice(0, 6).map((c) => (
                        <div
                          key={`${c.country}-${c.city}`}
                          className="flex justify-between"
                        >
                          <span className="truncate text-[#17243A]/85">
                            {c.city}, {c.country}
                          </span>
                          <span className="font-mono font-semibold text-[#2457D6]">
                            {c.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            <section className="saas-card rounded-2xl p-6">
              <div className="mb-4 flex items-center gap-2">
                <Share2 className="h-4 w-4 text-[#2457D6]" />
                <h2 className="text-base font-semibold text-[#17243A]">
                  Top Referrers
                </h2>
              </div>
              {renderBarList(referrers, 'No referrer data yet.')}
            </section>

            <section className="saas-card rounded-2xl p-6">
              <div className="mb-4 flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#13A895]" />
                <h2 className="text-base font-semibold text-[#17243A]">
                  Top Performing QR Codes
                </h2>
              </div>
              {topQrs.length === 0 ? (
                <p className="text-xs text-[#17243A]/55">No scans recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {topQrs.map((q) => (
                    <Link
                      key={q.id}
                      href={`/dashboard/qr/${q.id}`}
                      className="flex items-center justify-between rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] px-3.5 py-2.5 text-xs hover:border-[#2457D6]/45"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-[#17243A]">
                          {q.title}
                        </div>
                        <div className="font-mono text-[#2457D6]">
                          /r/{q.shortCode} • {q.qrType}
                        </div>
                      </div>
                      <span className="font-mono text-sm font-bold text-[#17243A]">
                        {q.scans}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
