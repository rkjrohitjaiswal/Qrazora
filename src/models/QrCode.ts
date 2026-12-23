import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export type QrStatus = 'active' | 'paused';
export type QrMode = 'dynamic' | 'static';
export type QrType =
  | 'url'
  | 'vcard'
  | 'wifi'
  | 'email'
  | 'phone'
  | 'sms'
  | 'text'
  | 'whatsapp'
  | 'upi'
  | 'multilink';

export interface IQrStyle {
  foregroundColor: string;
  backgroundColor: string;
  size: number;
  margin: number;
  dotStyle: 'square' | 'dots' | 'rounded' | 'classy' | 'classy-rounded';
  cornerStyle: 'square' | 'dot' | 'extra-rounded';
  errorCorrectionLevel: 'L' | 'M' | 'Q' | 'H';
  logoDataUrl: string;
  logoUrl?: string;
  gradientEnabled?: boolean;
  gradientType?: 'linear' | 'radial';
  gradientColorSecondary?: string;
  frameStyle?: 'none' | 'minimal' | 'badge' | 'card';
  frameText?: string;
  frameColor?: string;
}

export interface IQrCode extends Document {
  shortCode: string;
  title: string;
  destinationUrl: string;
  status: QrStatus;
  scanCount: number;
  ownerId: string;
  qrMode: QrMode;
  qrType: QrType;
  payload?: Record<string, unknown>;
  folderId: Types.ObjectId | null;
  expiresAt?: Date | null;
  maxScans?: number | null;
  passwordHash?: string | null;
  style: IQrStyle;
  lastScannedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const QrStyleSchema = new Schema<IQrStyle>(
  {
    foregroundColor: { type: String, default: '#E87945' },
    backgroundColor: { type: String, default: '#090A0C' },
    size: { type: Number, default: 320 },
    margin: { type: Number, default: 12 },
    dotStyle: {
      type: String,
      enum: ['square', 'dots', 'rounded', 'classy', 'classy-rounded'],
      default: 'rounded',
    },
    cornerStyle: {
      type: String,
      enum: ['square', 'dot', 'extra-rounded'],
      default: 'extra-rounded',
    },
    errorCorrectionLevel: {
      type: String,
      enum: ['L', 'M', 'Q', 'H'],
      default: 'H',
    },
    logoDataUrl: { type: String, default: '' },
    logoUrl: { type: String, default: '' },
    gradientEnabled: { type: Boolean, default: false },
    gradientType: {
      type: String,
      enum: ['linear', 'radial'],
      default: 'linear',
    },
    gradientColorSecondary: { type: String, default: '#A84E32' },
    frameStyle: {
      type: String,
      enum: ['none', 'minimal', 'badge', 'card'],
      default: 'none',
    },
    frameText: { type: String, default: 'SCAN ME', maxlength: 32 },
    frameColor: { type: String, default: '#E87945' },
  },
  { _id: false }
);

const QrCodeSchema = new Schema<IQrCode>(
  {
    shortCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
      immutable: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    destinationUrl: {
      type: String,
      default: '',
      trim: true,
      maxlength: 2048,
    },
    status: {
      type: String,
      enum: ['active', 'paused'],
      default: 'active',
      index: true,
    },
    scanCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    ownerId: {
      type: String,
      required: true,
      default: 'admin',
      index: true,
    },
    qrMode: {
      type: String,
      enum: ['dynamic', 'static'],
      default: 'dynamic',
    },
    qrType: {
      type: String,
      enum: [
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
      default: 'url',
      index: true,
    },
    payload: {
      type: Schema.Types.Mixed,
      default: {},
    },
    folderId: {
      type: Schema.Types.ObjectId,
      ref: 'Folder',
      default: null,
      index: true,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    maxScans: {
      type: Number,
      default: null,
      min: 1,
    },
    passwordHash: {
      type: String,
      default: null,
      select: false,
    },
    style: {
      type: QrStyleSchema,
      default: () => ({}),
    },
    lastScannedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

QrCodeSchema.index({ ownerId: 1, createdAt: -1 });
QrCodeSchema.index({ ownerId: 1, status: 1, createdAt: -1 });
QrCodeSchema.index({ ownerId: 1, folderId: 1, createdAt: -1 });

export const QrCode: Model<IQrCode> =
  mongoose.models.QrCode || mongoose.model<IQrCode>('QrCode', QrCodeSchema);
