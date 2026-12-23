import mongoose from 'mongoose';
import { QrCode } from '@/models/QrCode';
import { ScanEvent } from '@/models/ScanEvent';
import { ScanDailyStat } from '@/models/ScanDailyStat';
import { User } from '@/models/User';
import { toUtcDateKey } from '@/lib/analytics-parser';

export interface AnalyticsDateRange {
  startDate: Date;
  endDate: Date;
  startKey: string;
  endKey: string;
  days: number;
}

export function parseAnalyticsDateRange(options: {
  range?: string | null;
  from?: string | null;
  to?: string | null;
  maxRetentionDays?: number;
}): AnalyticsDateRange {
  const maxDays = Math.max(1, options.maxRetentionDays ?? 365);
  const now = new Date();
  const endDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999)
  );

  let startDate: Date | null = null;
  let customEnd: Date | null = null;

  if (options.range === 'custom' && options.from) {
    const parsedFrom = new Date(options.from);
    if (!Number.isNaN(parsedFrom.getTime())) {
      startDate = new Date(
        Date.UTC(
          parsedFrom.getUTCFullYear(),
          parsedFrom.getUTCMonth(),
          parsedFrom.getUTCDate(),
          0,
          0,
          0,
          0
        )
      );
    }
    if (options.to) {
      const parsedTo = new Date(options.to);
      if (!Number.isNaN(parsedTo.getTime())) {
        customEnd = new Date(
          Date.UTC(
            parsedTo.getUTCFullYear(),
            parsedTo.getUTCMonth(),
            parsedTo.getUTCDate(),
            23,
            59,
            59,
            999
          )
        );
      }
    }
  }

  const effectiveEnd = customEnd && customEnd <= endDate ? customEnd : endDate;

  if (!startDate) {
    const presetDays =
      options.range === '7d' ? 7 : options.range === '90d' ? 90 : 30;
    const clampedDays = Math.min(presetDays, maxDays);
    startDate = new Date(effectiveEnd.getTime() - (clampedDays - 1) * 86_400_000);
    startDate.setUTCHours(0, 0, 0, 0);
  } else {
    const minAllowedStart = new Date(endDate.getTime() - (maxDays - 1) * 86_400_000);
    minAllowedStart.setUTCHours(0, 0, 0, 0);
    if (startDate < minAllowedStart) {
      startDate = minAllowedStart;
    }
    if (startDate > effectiveEnd) {
      startDate = new Date(effectiveEnd);
      startDate.setUTCHours(0, 0, 0, 0);
    }
  }

  const days = Math.max(
    1,
    Math.floor((effectiveEnd.getTime() - startDate.getTime()) / 86_400_000) + 1
  );

  return {
    startDate,
    endDate: effectiveEnd,
    startKey: toUtcDateKey(startDate),
    endKey: toUtcDateKey(effectiveEnd),
    days,
  };
}

/**
 * Idempotently computes and upserts ScanDailyStat for a single QR + UTC date from ScanEvents.
 * Calling this multiple times for the same (qrCodeId, dateKey) produces identical results.
 */
export async function rebuildDailyStatForDate(
  qrCodeId: mongoose.Types.ObjectId | string,
  ownerId: string,
  dateKey: string
): Promise<void> {
  const objectId =
    typeof qrCodeId === 'string' ? new mongoose.Types.ObjectId(qrCodeId) : qrCodeId;
  const dayStart = new Date(`${dateKey}T00:00:00.000Z`);
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);

  const [agg] = await ScanEvent.aggregate<{
    totalScans: number;
    ips: string[];
  }>([
    {
      $match: {
        qrCodeId: objectId,
        scannedAt: { $gte: dayStart, $lt: dayEnd },
      },
    },
    {
      $group: {
        _id: null,
        totalScans: { $sum: 1 },
        ips: { $addToSet: '$ipHash' },
      },
    },
  ]).exec();

  const totalScans = agg?.totalScans ?? 0;
  const uniqueVisitors = (agg?.ips ?? []).filter((ip) => Boolean(ip)).length;

  await ScanDailyStat.updateOne(
    { qrCodeId: objectId, date: dateKey },
    {
      $set: {
        ownerId,
        totalScans,
        uniqueVisitors,
      },
    },
    { upsert: true }
  ).exec();
}

function buildScanMatch(
  ownerId: string | null,
  range: AnalyticsDateRange,
  qrId?: string | null
): Record<string, unknown> | null {
  const match: Record<string, unknown> = {
    scannedAt: { $gte: range.startDate, $lte: range.endDate },
  };
  if (ownerId !== null) {
    match.ownerId = ownerId;
  }
  if (qrId) {
    if (!mongoose.isValidObjectId(qrId)) return null;
    match.qrCodeId = new mongoose.Types.ObjectId(qrId);
  }
  return match;
}

export async function getAnalyticsOverview(
  ownerId: string,
  range: AnalyticsDateRange
) {
  const [scanSummary, activeQrs, topQrs] = await Promise.all([
    ScanEvent.aggregate<{ totalScans: number; ips: string[] }>([
      {
        $match: {
          ownerId,
          scannedAt: { $gte: range.startDate, $lte: range.endDate },
        },
      },
      {
        $group: {
          _id: null,
          totalScans: { $sum: 1 },
          ips: { $addToSet: '$ipHash' },
        },
      },
    ]).exec(),
    QrCode.countDocuments({ ownerId, status: 'active' }).exec(),
    ScanEvent.aggregate<{
      _id: mongoose.Types.ObjectId;
      scans: number;
      shortCode: string;
    }>([
      {
        $match: {
          ownerId,
          scannedAt: { $gte: range.startDate, $lte: range.endDate },
        },
      },
      {
        $group: {
          _id: '$qrCodeId',
          scans: { $sum: 1 },
          shortCode: { $first: '$shortCode' },
        },
      },
      { $sort: { scans: -1 } },
      { $limit: 5 },
    ]).exec(),
  ]);

  const topQrIds = topQrs.map((t) => t._id);
  const qrDocs =
    topQrIds.length > 0
      ? await QrCode.find({ _id: { $in: topQrIds }, ownerId })
          .select('_id title shortCode qrType status')
          .lean()
          .exec()
      : [];
  const qrMap = new Map(qrDocs.map((d) => [String(d._id), d]));

  const summary = scanSummary[0];
  const uniqueVisitors = (summary?.ips ?? []).filter(Boolean).length;

  return {
    totalScans: summary?.totalScans ?? 0,
    uniqueVisitors,
    activeQrs,
    topQrs: topQrs.map((t) => {
      const doc = qrMap.get(String(t._id));
      return {
        id: String(t._id),
        title: doc?.title ?? t.shortCode,
        shortCode: doc?.shortCode ?? t.shortCode,
        qrType: doc?.qrType ?? 'url',
        scans: t.scans,
      };
    }),
  };
}

export async function getAnalyticsTimeline(
  ownerId: string | null,
  range: AnalyticsDateRange,
  qrId?: string | null
) {
  const match: Record<string, unknown> = {
    date: { $gte: range.startKey, $lte: range.endKey },
  };
  if (ownerId !== null) match.ownerId = ownerId;
  if (qrId) {
    if (!mongoose.isValidObjectId(qrId)) return [];
    match.qrCodeId = new mongoose.Types.ObjectId(qrId);
  }

  const rows = await ScanDailyStat.aggregate<{
    _id: string;
    totalScans: number;
    uniqueVisitors: number;
  }>([
    { $match: match },
    {
      $group: {
        _id: '$date',
        totalScans: { $sum: '$totalScans' },
        uniqueVisitors: { $sum: '$uniqueVisitors' },
      },
    },
    { $sort: { _id: 1 } },
  ]).exec();

  const rowMap = new Map(rows.map((r) => [r._id, r]));
  const timeline: { date: string; totalScans: number; uniqueVisitors: number }[] = [];

  for (let i = 0; i < range.days; i++) {
    const d = new Date(range.startDate.getTime() + i * 86_400_000);
    const key = toUtcDateKey(d);
    const hit = rowMap.get(key);
    timeline.push({
      date: key,
      totalScans: hit?.totalScans ?? 0,
      uniqueVisitors: hit?.uniqueVisitors ?? 0,
    });
  }

  return timeline;
}

export async function getAnalyticsDevices(
  ownerId: string | null,
  range: AnalyticsDateRange,
  qrId?: string | null
) {
  const match = buildScanMatch(ownerId, range, qrId);
  if (!match) return { deviceTypes: [], browsers: [], operatingSystems: [] };

  const [deviceTypes, browsers, operatingSystems] = await Promise.all([
    ScanEvent.aggregate<{ _id: string; count: number }>([
      { $match: match },
      { $group: { _id: { $ifNull: ['$deviceType', 'unknown'] }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]).exec(),
    ScanEvent.aggregate<{ _id: string; count: number }>([
      { $match: match },
      { $group: { _id: { $ifNull: ['$browser', 'Unknown'] }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]).exec(),
    ScanEvent.aggregate<{ _id: string; count: number }>([
      { $match: match },
      { $group: { _id: { $ifNull: ['$os', 'Unknown'] }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]).exec(),
  ]);

  return {
    deviceTypes: deviceTypes.map((d) => ({ name: d._id, count: d.count })),
    browsers: browsers.map((b) => ({ name: b._id, count: b.count })),
    operatingSystems: operatingSystems.map((o) => ({ name: o._id, count: o.count })),
  };
}

export async function getAnalyticsLocations(
  ownerId: string | null,
  range: AnalyticsDateRange,
  qrId?: string | null
) {
  const match = buildScanMatch(ownerId, range, qrId);
  if (!match) return { countries: [], cities: [] };

  const [countries, cities] = await Promise.all([
    ScanEvent.aggregate<{ _id: string; count: number }>([
      { $match: match },
      { $group: { _id: { $ifNull: ['$country', 'Unknown'] }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 15 },
    ]).exec(),
    ScanEvent.aggregate<{ _id: { country: string; city: string }; count: number }>([
      { $match: match },
      {
        $group: {
          _id: {
            country: { $ifNull: ['$country', 'Unknown'] },
            city: { $ifNull: ['$city', 'Unknown'] },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
      { $limit: 15 },
    ]).exec(),
  ]);

  return {
    countries: countries.map((c) => ({ name: c._id, count: c.count })),
    cities: cities.map((c) => ({
      country: c._id.country,
      city: c._id.city,
      count: c.count,
    })),
  };
}

export async function getAnalyticsReferrers(
  ownerId: string | null,
  range: AnalyticsDateRange,
  qrId?: string | null
) {
  const match = buildScanMatch(ownerId, range, qrId);
  if (!match) return { referrers: [] };

  const referrers = await ScanEvent.aggregate<{ _id: string; count: number }>([
    { $match: match },
    { $group: { _id: { $ifNull: ['$referrerHost', 'Direct'] }, count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 15 },
  ]).exec();

  return {
    referrers: referrers.map((r) => ({ name: r._id, count: r.count })),
  };
}

export async function getQrAnalyticsDetail(
  id: string,
  ownerId: string,
  range: AnalyticsDateRange,
  page = 1,
  limit = 20
) {
  if (!mongoose.isValidObjectId(id)) return null;
  const qr = await QrCode.findOne({ _id: id, ownerId })
    .select('_id title shortCode qrType qrMode status scanCount lastScannedAt createdAt')
    .lean()
    .exec();

  if (!qr) return null;

  const safePage = Math.max(1, Math.floor(page));
  const safeLimit = Math.min(50, Math.max(1, Math.floor(limit)));
  const eventMatch = {
    qrCodeId: qr._id,
    ownerId,
    scannedAt: { $gte: range.startDate, $lte: range.endDate },
  };

  const [
    summaryAgg,
    timeline,
    devices,
    locations,
    referrers,
    totalEvents,
    recentEvents,
  ] = await Promise.all([
    ScanEvent.aggregate<{ totalScans: number; ips: string[] }>([
      { $match: eventMatch },
      {
        $group: {
          _id: null,
          totalScans: { $sum: 1 },
          ips: { $addToSet: '$ipHash' },
        },
      },
    ]).exec(),
    getAnalyticsTimeline(ownerId, range, id),
    getAnalyticsDevices(ownerId, range, id),
    getAnalyticsLocations(ownerId, range, id),
    getAnalyticsReferrers(ownerId, range, id),
    ScanEvent.countDocuments(eventMatch).exec(),
    ScanEvent.find(eventMatch)
      .sort({ scannedAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .select('scannedAt country city deviceType os browser referrerHost')
      .lean()
      .exec(),
  ]);

  const summary = summaryAgg[0];
  const uniqueVisitors = (summary?.ips ?? []).filter(Boolean).length;

  return {
    qr: {
      id: String(qr._id),
      title: qr.title,
      shortCode: qr.shortCode,
      qrType: qr.qrType ?? 'url',
      qrMode: qr.qrMode ?? 'dynamic',
      status: qr.status,
      allTimeScans: qr.scanCount,
    },
    summary: {
      totalScans: summary?.totalScans ?? 0,
      uniqueVisitors,
    },
    timeline,
    devices,
    locations,
    referrers: referrers.referrers,
    history: {
      items: recentEvents.map((e) => ({
        scannedAt: e.scannedAt.toISOString(),
        country: e.country ?? 'Unknown',
        city: e.city ?? 'Unknown',
        deviceType: e.deviceType ?? 'unknown',
        os: e.os ?? 'Unknown',
        browser: e.browser ?? 'Unknown',
        referrerHost: e.referrerHost ?? 'Direct',
      })),
      page: safePage,
      limit: safeLimit,
      total: totalEvents,
      totalPages: Math.max(1, Math.ceil(totalEvents / safeLimit)),
    },
  };
}

function escapeCsvCell(val: string): string {
  const safe = /^[=+\-@]/.test(val) ? `'${val}` : val;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export async function exportAnalyticsCsv(
  ownerId: string,
  range: AnalyticsDateRange,
  qrId?: string | null
): Promise<string | null> {
  const match = buildScanMatch(ownerId, range, qrId);
  if (!match) return null;

  const events = await ScanEvent.find(match)
    .sort({ scannedAt: -1 })
    .limit(10_000)
    .select('scannedAt shortCode country city deviceType os browser referrerHost')
    .lean()
    .exec();

  const header = 'scannedAt,shortCode,country,city,deviceType,os,browser,referrerHost';
  const rows = events.map((e) =>
    [
      escapeCsvCell(e.scannedAt.toISOString()),
      escapeCsvCell(e.shortCode),
      escapeCsvCell(e.country ?? 'Unknown'),
      escapeCsvCell(e.city ?? 'Unknown'),
      escapeCsvCell(e.deviceType ?? 'unknown'),
      escapeCsvCell(e.os ?? 'Unknown'),
      escapeCsvCell(e.browser ?? 'Unknown'),
      escapeCsvCell(e.referrerHost ?? 'Direct'),
    ].join(',')
  );

  return [header, ...rows].join('\n');
}

export async function getPlatformAdminAnalytics(range: AnalyticsDateRange) {
  const [totalUsers, totalQrs, activeQrs, scanAgg, timeline, devices, locations] =
    await Promise.all([
      User.countDocuments({}).exec(),
      QrCode.countDocuments({}).exec(),
      QrCode.countDocuments({ status: 'active' }).exec(),
      ScanEvent.aggregate<{ totalScans: number; ips: string[] }>([
        { $match: { scannedAt: { $gte: range.startDate, $lte: range.endDate } } },
        {
          $group: {
            _id: null,
            totalScans: { $sum: 1 },
            ips: { $addToSet: '$ipHash' },
          },
        },
      ]).exec(),
      getAnalyticsTimeline(null, range),
      getAnalyticsDevices(null, range),
      getAnalyticsLocations(null, range),
    ]);

  return {
    totalUsers,
    totalQrs,
    activeQrs,
    totalScans: scanAgg[0]?.totalScans ?? 0,
    uniqueVisitors: (scanAgg[0]?.ips ?? []).filter(Boolean).length,
    timeline,
    devices,
    locations,
  };
}
