import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type QrStatus = 'active' | 'paused';

export interface IQrStyle {
  foregroundColor: string;
  backgroundColor: string;
  size: number;
  margin: number;
  dotStyle: 'square' | 'dots' | 'rounded' | 'classy' | 'classy-rounded';
  cornerStyle: 'square' | 'dot' | 'extra-rounded';
  errorCorrectionLevel: 'L' | 'M' | 'Q' | 'H';
  logoDataUrl: string;
}

export interface IQrCode extends Document {
  shortCode: string;
  title: string;
  destinationUrl: string;
  status: QrStatus;
  scanCount: number;
  ownerId: string;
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
      required: true,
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

export const QrCode: Model<IQrCode> =
  mongoose.models.QrCode || mongoose.model<IQrCode>('QrCode', QrCodeSchema);
