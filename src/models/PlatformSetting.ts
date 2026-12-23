import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type ScanQuotaPolicy =
  | 'preserve_redirect_pause_analytics'
  | 'preserve_redirect_only';

export interface IPlatformSetting extends Document {
  key: 'global';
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
  createdAt: Date;
  updatedAt: Date;
}

const DEFAULT_ALLOWED_TYPES = [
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
];

const PlatformSettingSchema = new Schema<IPlatformSetting>(
  {
    key: {
      type: String,
      enum: ['global'],
      default: 'global',
      unique: true,
    },
    registrationEnabled: { type: Boolean, default: true },
    maintenanceMode: { type: Boolean, default: false },
    freePlanMaxQrs: { type: Number, default: 5, min: 1, max: 100 },
    freePlanMaxMonthlyScans: { type: Number, default: 1000, min: 100, max: 100_000 },
    allowedQrTypes: { type: [String], default: () => [...DEFAULT_ALLOWED_TYPES] },
    maxLogoSizeKb: { type: Number, default: 250, min: 10, max: 1024 },
    scanRetentionDaysDefault: { type: Number, default: 365, min: 7, max: 3650 },
    announcementBanner: { type: String, default: '', maxlength: 300, trim: true },
    scanQuotaPolicy: {
      type: String,
      enum: ['preserve_redirect_pause_analytics', 'preserve_redirect_only'],
      default: 'preserve_redirect_pause_analytics',
    },
    updatedBy: { type: String, default: 'system' },
  },
  { timestamps: true }
);

export const PlatformSetting: Model<IPlatformSetting> =
  mongoose.models.PlatformSetting ||
  mongoose.model<IPlatformSetting>('PlatformSetting', PlatformSettingSchema);
