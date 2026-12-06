import { createHash } from 'crypto';
import mongoose from 'mongoose';
import { QrCode, type IQrCode } from '@/models/QrCode';
import { ScanEvent } from '@/models/ScanEvent';
import { generateShortCode } from '@/lib/shortcode';
import type { CreateQrInput, UpdateQrInput } from '@/lib/validation';
import { qrStyleSchema } from '@/lib/validation';

export interface QrCodeDTO {
  id: string;
  shortCode: string;
  title: string;
  destinationUrl: string;
  status: 'active' | 'paused';
  scanCount: number;
  style: IQrCode['style'];
  lastScannedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function toDto(doc: IQrCode): QrCodeDTO {
  return {
    id: String(doc._id),
    shortCode: doc.shortCode,
    title: doc.title,
    destinationUrl: doc.destinationUrl,
    status: doc.status,
    scanCount: doc.scanCount,
    style: doc.style,
    lastScannedAt: doc.lastScannedAt ? doc.lastScannedAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function hashIp(ip: string): string {
  if (!ip || ip === 'unknown') return '';
  const salt = process.env.ADMIN_SESSION_SECRET || 'qrazora-scan-salt';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

/**
 * Creates a new dynamic QR record with a unique cryptographically random shortCode.
 */
export async function createQrCode(
  input: CreateQrInput,
  ownerId: string
): Promise<QrCodeDTO> {
  const style = qrStyleSchema.parse(input.style ?? {});
  const maxAttempts = 5;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const shortCode = generateShortCode(8);
    try {
      const created = await QrCode.create({
        shortCode,
        title: input.title,
        destinationUrl: input.destinationUrl,
        status: 'active',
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

export async function getQrCodeById(
  id: string,
  ownerId: string
): Promise<QrCodeDTO | null> {
  if (!mongoose.isValidObjectId(id)) return null;
  const doc = await QrCode.findOne({ _id: id, ownerId }).exec();
  return doc ? toDto(doc) : null;
}

export async function updateQrCode(
  id: string,
  ownerId: string,
  input: UpdateQrInput
): Promise<QrCodeDTO | null> {
  if (!mongoose.isValidObjectId(id)) return null;

  const updateFields: Record<string, unknown> = {};
  if (input.title !== undefined) updateFields.title = input.title;
  if (input.destinationUrl !== undefined) updateFields.destinationUrl = input.destinationUrl;
  if (input.status !== undefined) updateFields.status = input.status;
  if (input.style !== undefined) updateFields.style = qrStyleSchema.parse(input.style);

  const updated = await QrCode.findOneAndUpdate(
    { _id: id, ownerId },
    { $set: updateFields },
    { returnDocument: 'after', runValidators: true }
  ).exec();

  return updated ? toDto(updated) : null;
}

export async function deleteQrCode(
  id: string,
  ownerId: string
): Promise<boolean> {
  if (!mongoose.isValidObjectId(id)) return false;

  const deleted = await QrCode.findOneAndDelete({ _id: id, ownerId }).exec();
  if (!deleted) return false;

  await ScanEvent.deleteMany({ qrCodeId: deleted._id }).exec();
  return true;
}

export type RedirectResolution =
  | { status: 'active'; destinationUrl: string }
  | { status: 'paused'; title: string }
  | { status: 'not_found' };

/**
 * Lightweight redirect lookup + atomic scan recording.
 * Only selects minimal fields needed for HTTP 302 resolution.
 */
export async function resolveAndTrackRedirect(
  shortCode: string,
  meta: { userAgent?: string; referer?: string; ip?: string }
): Promise<RedirectResolution> {
  const qr = await QrCode.findOne({ shortCode })
    .select('_id destinationUrl status title')
    .lean()
    .exec();

  if (!qr) {
    return { status: 'not_found' };
  }

  if (qr.status === 'paused') {
    return { status: 'paused', title: qr.title };
  }

  // Record scan count & event safely; tracking errors must not block redirect
  try {
    await Promise.all([
      QrCode.updateOne(
        { _id: qr._id },
        { $inc: { scanCount: 1 }, $set: { lastScannedAt: new Date() } }
      ).exec(),
      ScanEvent.create({
        qrCodeId: qr._id,
        shortCode,
        scannedAt: new Date(),
        userAgent: (meta.userAgent ?? '').slice(0, 300),
        referer: (meta.referer ?? '').slice(0, 300),
        ipHash: hashIp(meta.ip ?? ''),
      }),
    ]);
  } catch {
    // Intentionally swallowed so transient analytics write issues do not break user redirect
  }

  return { status: 'active', destinationUrl: qr.destinationUrl };
}
