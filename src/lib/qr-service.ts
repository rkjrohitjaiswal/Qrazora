import { randomUUID } from 'crypto';
import mongoose from 'mongoose';
import { QrCode, type IQrCode, type QrMode, type QrType } from '@/models/QrCode';
import { ScanEvent } from '@/models/ScanEvent';
import { ScanDailyStat } from '@/models/ScanDailyStat';
import { User } from '@/models/User';
import {
  extractReferrerHost,
  hashScanIp,
  parseUserAgent,
  toUtcDateKey,
} from '@/lib/analytics-parser';
import { rebuildDailyStatForDate } from '@/lib/analytics-service';
import { hashPassword, verifyPassword } from '@/lib/auth';
import { checkMonthlyScanQuota } from '@/lib/entitlements';
import { verifyFolderOwnership } from '@/lib/folder-service';
import { getPlatformSettings } from '@/lib/platform-settings';
import { generateShortCode } from '@/lib/shortcode';
import {
  type CreateQrInput,
  type UpdateQrInput,
  qrStyleSchema,
  validateTypedPayload,
} from '@/lib/validation';

export interface QrCodeDTO {
  id: string;
  shortCode: string;
  title: string;
  destinationUrl: string;
  status: 'active' | 'paused';
  qrMode: QrMode;
  qrType: QrType;
  payload: Record<string, unknown>;
  folderId: string | null;
  expiresAt: string | null;
  maxScans: number | null;
  hasPassword: boolean;
  scanCount: number;
  style: IQrCode['style'];
  lastScannedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QrDashboardStats {
  totalCount: number;
  activeCount: number;
  pausedCount: number;
  totalScans: number;
}

export interface PaginatedQrResult {
  items: QrCodeDTO[];
  page: number;
  limit: number;
  totalFiltered: number;
  totalPages: number;
  stats: QrDashboardStats;
}

function toPlainStyle(style: IQrCode['style']): IQrCode['style'] {
  const raw =
    style && typeof (style as unknown as { toObject?: () => IQrCode['style'] }).toObject === 'function'
      ? (style as unknown as { toObject: () => IQrCode['style'] }).toObject()
      : style;
  return JSON.parse(JSON.stringify(raw ?? {})) as IQrCode['style'];
}

function toPlainPayload(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== 'object') return {};
  const raw =
    typeof (payload as { toObject?: () => unknown }).toObject === 'function'
      ? (payload as { toObject: () => unknown }).toObject()
      : payload;
  try {
    return JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function toDto(doc: IQrCode): QrCodeDTO {
  return {
    id: String(doc._id),
    shortCode: doc.shortCode,
    title: doc.title,
    destinationUrl: doc.destinationUrl,
    status: doc.status,
    qrMode: doc.qrMode ?? 'dynamic',
    qrType: doc.qrType ?? 'url',
    payload: toPlainPayload(doc.payload),
    folderId: doc.folderId ? String(doc.folderId) : null,
    expiresAt: doc.expiresAt ? doc.expiresAt.toISOString() : null,
    maxScans: doc.maxScans ?? null,
    hasPassword: Boolean(doc.passwordHash),
    scanCount: doc.scanCount,
    style: toPlainStyle(doc.style),
    lastScannedAt: doc.lastScannedAt ? doc.lastScannedAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

/**
 * Creates a new dynamic QR record with a unique cryptographically random shortCode.
 */
export async function createQrCode(
  input: Partial<CreateQrInput> & { title: string; destinationUrl?: string },
  ownerId: string
): Promise<QrCodeDTO> {
  const qrType = input.qrType ?? 'url';
  const qrMode = input.qrMode ?? 'dynamic';
  const validated = validateTypedPayload(qrType, input.destinationUrl, input.payload);
  if (!validated.ok) {
    throw new Error(`VALIDATION:${validated.error}`);
  }

  const style = qrStyleSchema.parse(input.style ?? {});
  let resolvedFolderId: mongoose.Types.ObjectId | null = null;
  if (input.folderId) {
    resolvedFolderId = await verifyFolderOwnership(input.folderId, ownerId);
    if (!resolvedFolderId) {
      throw new Error('Selected folder was not found.');
    }
  }

  const passwordHash = input.password ? await hashPassword(input.password) : null;
  const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
  const maxScans = input.maxScans ?? null;

  const maxAttempts = 5;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const shortCode = generateShortCode(8);
    try {
      const created = await QrCode.create({
        shortCode,
        title: input.title,
        destinationUrl: validated.destinationUrl,
        status: 'active',
        qrMode,
        qrType,
        payload: validated.payload,
        folderId: resolvedFolderId,
        expiresAt,
        maxScans,
        passwordHash,
        scanCount: 0,
        ownerId,
        style,
      });
      return toDto(created);
    } catch (err: unknown) {
      const isDuplicate =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: number }).code === 11000;
      if (!isDuplicate || attempt === maxAttempts - 1) {
        throw err;
      }
    }
  }

  throw new Error('Failed to generate a unique short code.');
}

export async function listQrCodes(ownerId: string): Promise<QrCodeDTO[]> {
  const docs = await QrCode.find({ ownerId }).sort({ createdAt: -1 }).exec();
  return docs.map(toDto);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function getQrOverviewStats(ownerId: string): Promise<QrDashboardStats> {
  const [agg] = await QrCode.aggregate<{
    totalCount: number;
    activeCount: number;
    pausedCount: number;
    totalScans: number;
  }>([
    { $match: { ownerId } },
    {
      $group: {
        _id: null,
        totalCount: { $sum: 1 },
        activeCount: {
          $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] },
        },
        pausedCount: {
          $sum: { $cond: [{ $eq: ['$status', 'paused'] }, 1, 0] },
        },
        totalScans: { $sum: '$scanCount' },
      },
    },
  ]).exec();

  return (
    agg ?? {
      totalCount: 0,
      activeCount: 0,
      pausedCount: 0,
      totalScans: 0,
    }
  );
}

export async function queryQrCodes(
  ownerId: string,
  options?: {
    q?: string;
    status?: 'all' | 'active' | 'paused';
    qrType?: string;
    folderId?: string;
    page?: number;
    limit?: number;
  }
): Promise<PaginatedQrResult> {
  const page = Math.max(1, Math.floor(options?.page ?? 1));
  const limit = Math.min(50, Math.max(1, Math.floor(options?.limit ?? 12)));

  const filter: Record<string, unknown> = { ownerId };

  const search = options?.q?.trim();
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ title: regex }, { shortCode: regex }];
  }

  if (options?.status === 'active' || options?.status === 'paused') {
    filter.status = options.status;
  }

  if (options?.qrType && options.qrType !== 'all') {
    filter.qrType = options.qrType;
  }

  if (options?.folderId && options.folderId !== 'all') {
    if (options.folderId === 'unfiled') {
      filter.folderId = null;
    } else if (mongoose.isValidObjectId(options.folderId)) {
      filter.folderId = new mongoose.Types.ObjectId(options.folderId);
    } else {
      // Invalid folder filter returns empty page safely
      return {
        items: [],
        page: 1,
        limit,
        totalFiltered: 0,
        totalPages: 1,
        stats: await getQrOverviewStats(ownerId),
      };
    }
  }

  const [totalFiltered, stats] = await Promise.all([
    QrCode.countDocuments(filter).exec(),
    getQrOverviewStats(ownerId),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalFiltered / limit));
  const safePage = Math.min(page, totalPages);

  const docs = await QrCode.find(filter)
    .sort({ createdAt: -1 })
    .skip((safePage - 1) * limit)
    .limit(limit)
    .exec();

  return {
    items: docs.map(toDto),
    page: safePage,
    limit,
    totalFiltered,
    totalPages,
    stats,
  };
}

export async function getQrCodeById(
  id: string,
  ownerId: string
): Promise<QrCodeDTO | null> {
  if (!mongoose.isValidObjectId(id)) return null;
  const doc = await QrCode.findOne({ _id: id, ownerId }).select('+passwordHash').exec();
  return doc ? toDto(doc) : null;
}

export async function updateQrCode(
  id: string,
  ownerId: string,
  input: UpdateQrInput
): Promise<QrCodeDTO | null> {
  if (!mongoose.isValidObjectId(id)) return null;

  const existing = await QrCode.findOne({ _id: id, ownerId }).select('+passwordHash').exec();
  if (!existing) return null;

  const updateFields: Record<string, unknown> = {};
  if (input.title !== undefined) updateFields.title = input.title;
  if (input.status !== undefined) updateFields.status = input.status;

  const effectiveType = input.qrType ?? existing.qrType ?? 'url';
  if (
    input.qrType !== undefined ||
    input.destinationUrl !== undefined ||
    input.payload !== undefined
  ) {
    const validated = validateTypedPayload(
      effectiveType,
      input.destinationUrl ?? existing.destinationUrl,
      input.payload ?? existing.payload
    );
    if (!validated.ok) {
      throw new Error(`VALIDATION:${validated.error}`);
    }
    updateFields.qrType = effectiveType;
    updateFields.destinationUrl = validated.destinationUrl;
    updateFields.payload = validated.payload;
  }

  if (input.folderId !== undefined) {
    if (input.folderId === null || input.folderId === '') {
      updateFields.folderId = null;
    } else {
      const verifiedFolder = await verifyFolderOwnership(input.folderId, ownerId);
      if (!verifiedFolder) {
        throw new Error('Selected folder was not found.');
      }
      updateFields.folderId = verifiedFolder;
    }
  }

  if (input.expiresAt !== undefined) {
    updateFields.expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
  }
  if (input.maxScans !== undefined) {
    updateFields.maxScans = input.maxScans;
  }
  if (input.password !== undefined) {
    updateFields.passwordHash = input.password
      ? await hashPassword(input.password)
      : null;
  }
  if (input.style !== undefined) updateFields.style = qrStyleSchema.parse(input.style);

  const updated = await QrCode.findOneAndUpdate(
    { _id: id, ownerId },
    { $set: updateFields },
    { returnDocument: 'after', runValidators: true }
  )
    .select('+passwordHash')
    .exec();

  return updated ? toDto(updated) : null;
}

export async function deleteQrCode(
  id: string,
  ownerId: string
): Promise<boolean> {
  if (!mongoose.isValidObjectId(id)) return false;

  const deleted = await QrCode.findOneAndDelete({ _id: id, ownerId }).exec();
  if (!deleted) return false;

  await Promise.all([
    ScanEvent.deleteMany({ qrCodeId: deleted._id }).exec(),
    ScanDailyStat.deleteMany({ qrCodeId: deleted._id }).exec(),
  ]);
  return true;
}

export async function duplicateQrCode(
  id: string,
  ownerId: string
): Promise<QrCodeDTO | null> {
  if (!mongoose.isValidObjectId(id)) return null;
  const source = await QrCode.findOne({ _id: id, ownerId }).exec();
  if (!source) return null;

  const baseTitle = `${source.title} (Copy)`.slice(0, 120);
  const maxAttempts = 5;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const shortCode = generateShortCode(8);
    try {
      const duplicated = await QrCode.create({
        shortCode,
        title: baseTitle,
        destinationUrl: source.destinationUrl,
        status: 'active',
        qrMode: source.qrMode ?? 'dynamic',
        qrType: source.qrType ?? 'url',
        payload: source.payload ?? {},
        folderId: source.folderId ?? null,
        expiresAt: source.expiresAt ?? null,
        maxScans: source.maxScans ?? null,
        scanCount: 0,
        ownerId,
        style: source.style,
      });
      return toDto(duplicated);
    } catch (err: unknown) {
      const isDuplicate =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: number }).code === 11000;
      if (!isDuplicate || attempt === maxAttempts - 1) {
        throw err;
      }
    }
  }

  throw new Error('Failed to generate a unique short code.');
}

export async function bulkUpdateQrCodes(
  ownerId: string,
  ids: string[],
  action: 'pause' | 'resume' | 'delete' | 'move_folder',
  folderId?: string | null
): Promise<{ affectedCount: number }> {
  const objectIds = ids
    .filter((id) => mongoose.isValidObjectId(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  if (objectIds.length === 0) {
    return { affectedCount: 0 };
  }

  const filter = { _id: { $in: objectIds }, ownerId };

  if (action === 'pause' || action === 'resume') {
    const nextStatus = action === 'pause' ? 'paused' : 'active';
    const res = await QrCode.updateMany(filter, {
      $set: { status: nextStatus },
    }).exec();
    return { affectedCount: res.modifiedCount };
  }

  if (action === 'move_folder') {
    let targetFolder: mongoose.Types.ObjectId | null = null;
    if (folderId) {
      targetFolder = await verifyFolderOwnership(folderId, ownerId);
      if (!targetFolder) {
        throw new Error('Selected folder was not found.');
      }
    }
    const res = await QrCode.updateMany(filter, {
      $set: { folderId: targetFolder },
    }).exec();
    return { affectedCount: res.modifiedCount };
  }

  // Delete + clean up ScanEvents for owned QRs only
  const ownedDocs = await QrCode.find(filter).select('_id').lean().exec();
  if (ownedDocs.length === 0) {
    return { affectedCount: 0 };
  }

  const ownedIds = ownedDocs.map((d) => d._id);
  const delRes = await QrCode.deleteMany({
    _id: { $in: ownedIds },
    ownerId,
  }).exec();
  await Promise.all([
    ScanEvent.deleteMany({ qrCodeId: { $in: ownedIds } }).exec(),
    ScanDailyStat.deleteMany({ qrCodeId: { $in: ownedIds } }).exec(),
  ]);

  return { affectedCount: delRes.deletedCount };
}

export type RedirectResolution =
  | {
      status: 'active';
      qrType: QrType;
      title: string;
      destinationUrl: string;
      payload: Record<string, unknown>;
    }
  | { status: 'paused'; title: string }
  | { status: 'expired'; title: string }
  | { status: 'scan_limit_reached'; title: string }
  | { status: 'password_required'; title: string }
  | { status: 'password_invalid'; title: string }
  | { status: 'not_found' };

/**
 * Lightweight redirect lookup + atomic scan recording.
 * Only selects minimal fields needed for resolution.
 */
export async function resolveAndTrackRedirect(
  shortCode: string,
  meta: {
    userAgent?: string;
    referer?: string;
    ip?: string;
    country?: string;
    city?: string;
  },
  passwordAttempt?: string
): Promise<RedirectResolution> {
  const qr = await QrCode.findOne({ shortCode })
    .select(
      '_id ownerId destinationUrl status title qrType payload expiresAt maxScans scanCount +passwordHash'
    )
    .lean()
    .exec();

  if (!qr) {
    return { status: 'not_found' };
  }

  if (qr.status === 'paused') {
    return { status: 'paused', title: qr.title };
  }

  if (qr.expiresAt && new Date(qr.expiresAt).getTime() <= Date.now()) {
    return { status: 'expired', title: qr.title };
  }

  if (
    typeof qr.maxScans === 'number' &&
    qr.maxScans > 0 &&
    qr.scanCount >= qr.maxScans
  ) {
    return { status: 'scan_limit_reached', title: qr.title };
  }

  if (qr.passwordHash) {
    if (passwordAttempt === undefined) {
      return { status: 'password_required', title: qr.title };
    }
    const validPassword = await verifyPassword(passwordAttempt, qr.passwordHash);
    if (!validPassword) {
      return { status: 'password_invalid', title: qr.title };
    }
  }

  // Record scan count, event & daily stat safely; tracking errors or quota exhaustion must NEVER block redirect
  try {
    const now = new Date();
    const ownerId = qr.ownerId || 'admin';
    let pauseDetailedAnalytics = false;

    if (ownerId !== 'admin' && mongoose.isValidObjectId(ownerId)) {
      const [ownerDoc, settings] = await Promise.all([
        User.findById(ownerId).select('planId').lean().exec(),
        getPlatformSettings(),
      ]);
      if (ownerDoc && settings.scanQuotaPolicy === 'preserve_redirect_pause_analytics') {
        const quota = await checkMonthlyScanQuota(
          ownerId,
          ownerDoc.planId,
          settings.freePlanMaxMonthlyScans
        );
        if (!quota.allowed) {
          pauseDetailedAnalytics = true;
        }
      }
    }

    if (!pauseDetailedAnalytics) {
      const parsedUa = parseUserAgent(meta.userAgent ?? '');
      const ipHash = hashScanIp(meta.ip ?? '');
      const dateKey = toUtcDateKey(now);

      await Promise.all([
        QrCode.updateOne(
          { _id: qr._id },
          { $inc: { scanCount: 1 }, $set: { lastScannedAt: now } }
        ).exec(),
        ScanEvent.create({
          qrCodeId: qr._id,
          shortCode,
          ownerId,
          scanId: randomUUID(),
          scannedAt: now,
          userAgent: (meta.userAgent ?? '').slice(0, 300),
          referer: (meta.referer ?? '').slice(0, 300),
          referrerHost: extractReferrerHost(meta.referer ?? ''),
          ipHash,
          country: meta.country || 'Unknown',
          city: meta.city || 'Unknown',
          deviceType: parsedUa.deviceType,
          os: parsedUa.os,
          browser: parsedUa.browser,
        }),
      ]);

      await rebuildDailyStatForDate(qr._id, ownerId, dateKey);
    }
  } catch {
    // Intentionally swallowed so transient analytics write issues do not break user redirect
  }

  return {
    status: 'active',
    qrType: qr.qrType ?? 'url',
    title: qr.title,
    destinationUrl: qr.destinationUrl,
    payload: (qr.payload as Record<string, unknown>) ?? {},
  };
}
