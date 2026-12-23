import { cacheLife, cacheTag, revalidateTag } from 'next/cache';
import { recordAuditLog } from '@/lib/audit';
import { connectToDatabase } from '@/lib/db';
import {
  PlatformSetting,
  type ScanQuotaPolicy,
} from '@/models/PlatformSetting';

export interface PlatformSettingsDTO {
  registrationEnabled: boolean;
  maintenanceMode: boolean;
  freePlanMaxQrs: number;
  freePlanMaxMonthlyScans: number;
  allowedQrTypes: string[];
  maxLogoSizeKb: number;
  scanRetentionDaysDefault: number;
  announcementBanner: string;
  scanQuotaPolicy: ScanQuotaPolicy;
  updatedBy: string;
  updatedAt: string;
}

const DEFAULT_SETTINGS: PlatformSettingsDTO = {
  registrationEnabled: true,
  maintenanceMode: false,
  freePlanMaxQrs: 5,
  freePlanMaxMonthlyScans: 1000,
  allowedQrTypes: [
    'url',
    'vcard',
    'wifi',
    'email',
    'phone',
    'sms',
    'text',
    'whatsapp',
    'upi',
    'multilink',
  ],
  maxLogoSizeKb: 250,
  scanRetentionDaysDefault: 365,
  announcementBanner: '',
  scanQuotaPolicy: 'preserve_redirect_pause_analytics',
  updatedBy: 'system',
  updatedAt: new Date(0).toISOString(),
};

export const PLATFORM_SETTINGS_CACHE_TAG = 'platform-settings';
const SETTINGS_CACHE_TTL_MS = 30_000;

let cachedSettings: { value: PlatformSettingsDTO; expiresAt: number } | null = null;

export function resetPlatformSettingsCacheForTests(): void {
  cachedSettings = null;
}

function mapDocToDTO(doc: {
  registrationEnabled: boolean;
  maintenanceMode: boolean;
  freePlanMaxQrs: number;
  freePlanMaxMonthlyScans: number;
  allowedQrTypes: string[];
  maxLogoSizeKb: number;
  scanRetentionDaysDefault: number;
  announcementBanner: string;
  scanQuotaPolicy: ScanQuotaPolicy;
  updatedBy: string;
  updatedAt: Date;
}): PlatformSettingsDTO {
  return {
    registrationEnabled: doc.registrationEnabled,
    maintenanceMode: doc.maintenanceMode,
    freePlanMaxQrs: doc.freePlanMaxQrs,
    freePlanMaxMonthlyScans: doc.freePlanMaxMonthlyScans,
    allowedQrTypes: doc.allowedQrTypes,
    maxLogoSizeKb: doc.maxLogoSizeKb,
    scanRetentionDaysDefault: doc.scanRetentionDaysDefault,
    announcementBanner: doc.announcementBanner,
    scanQuotaPolicy: doc.scanQuotaPolicy,
    updatedBy: doc.updatedBy,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

async function fetchPlatformSettingsDoc(): Promise<PlatformSettingsDTO> {
  const doc = await PlatformSetting.findOneAndUpdate(
    { key: 'global' },
    { $setOnInsert: { key: 'global' } },
    { upsert: true, returnDocument: 'after' }
  )
    .lean()
    .exec();

  return mapDocToDTO(doc);
}

async function getCachedPlatformSettingsFromNext(): Promise<PlatformSettingsDTO> {
  'use cache';
  cacheLife({ revalidate: 30, expire: 3600 });
  cacheTag(PLATFORM_SETTINGS_CACHE_TAG);

  try {
    await connectToDatabase();
    return await fetchPlatformSettingsDoc();
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function getPlatformSettings(): Promise<PlatformSettingsDTO> {
  const now = performance.now();
  if (cachedSettings && cachedSettings.expiresAt > now) {
    return cachedSettings.value;
  }

  const dto = await fetchPlatformSettingsDoc();
  cachedSettings = { value: dto, expiresAt: performance.now() + SETTINGS_CACHE_TTL_MS };
  return dto;
}

export async function getPlatformSettingsSafe(): Promise<PlatformSettingsDTO> {
  if (process.env.VITEST !== 'true') {
    try {
      return await getCachedPlatformSettingsFromNext();
    } catch {
      return DEFAULT_SETTINGS;
    }
  }

  try {
    const now = performance.now();
    if (cachedSettings && cachedSettings.expiresAt > now) {
      return cachedSettings.value;
    }
    await connectToDatabase();
    return await getPlatformSettings();
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function updatePlatformSettings(
  actorId: string,
  input: Partial<Omit<PlatformSettingsDTO, 'updatedBy' | 'updatedAt'>>,
  ip?: string
): Promise<PlatformSettingsDTO> {
  const doc = await PlatformSetting.findOneAndUpdate(
    { key: 'global' },
    { $set: { ...input, updatedBy: actorId } },
    { upsert: true, returnDocument: 'after', runValidators: true }
  )
    .lean()
    .exec();

  await recordAuditLog({
    actorId,
    actorRole: 'admin',
    action: 'admin.settings_updated',
    targetType: 'session',
    targetId: 'global-settings',
    metadata: { updatedKeys: Object.keys(input) },
    ip,
  });

  const dto = mapDocToDTO(doc);
  cachedSettings = { value: dto, expiresAt: performance.now() + SETTINGS_CACHE_TTL_MS };

  try {
    revalidateTag(PLATFORM_SETTINGS_CACHE_TAG, { expire: 0 });
  } catch {
    // No Next.js static generation store in non-Next test environments
  }

  return dto;
}
