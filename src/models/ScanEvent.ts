import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import type { DeviceCategory } from '@/lib/analytics-parser';

export interface IScanEvent extends Document {
  qrCodeId: Types.ObjectId;
  shortCode: string;
  ownerId?: string;
  scanId?: string;
  scannedAt: Date;
  userAgent: string;
  referer: string;
  referrerHost?: string;
  ipHash: string;
  country?: string;
  city?: string;
  deviceType?: DeviceCategory;
  os?: string;
  browser?: string;
}

const ScanEventSchema = new Schema<IScanEvent>(
  {
    qrCodeId: {
      type: Schema.Types.ObjectId,
      ref: 'QrCode',
      required: true,
      index: true,
    },
    shortCode: {
      type: String,
      required: true,
      index: true,
    },
    ownerId: {
      type: String,
      default: 'admin',
      index: true,
    },
    scanId: {
      type: String,
      sparse: true,
      unique: true,
    },
    scannedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    userAgent: {
      type: String,
      default: '',
      maxlength: 300,
    },
    referer: {
      type: String,
      default: '',
      maxlength: 300,
    },
    referrerHost: {
      type: String,
      default: 'Direct',
      maxlength: 120,
    },
    ipHash: {
      type: String,
      default: '',
      maxlength: 64,
    },
    country: {
      type: String,
      default: 'Unknown',
      maxlength: 16,
    },
    city: {
      type: String,
      default: 'Unknown',
      maxlength: 80,
    },
    deviceType: {
      type: String,
      enum: ['mobile', 'tablet', 'desktop', 'bot', 'unknown'],
      default: 'unknown',
    },
    os: {
      type: String,
      default: 'Unknown',
      maxlength: 40,
    },
    browser: {
      type: String,
      default: 'Unknown',
      maxlength: 40,
    },
  },
  {
    versionKey: false,
  }
);

ScanEventSchema.index({ qrCodeId: 1, scannedAt: -1 });
ScanEventSchema.index({ ownerId: 1, scannedAt: -1 });

export const ScanEvent: Model<IScanEvent> =
  mongoose.models.ScanEvent || mongoose.model<IScanEvent>('ScanEvent', ScanEventSchema);
